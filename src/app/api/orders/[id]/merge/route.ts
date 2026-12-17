import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { getWholesaleSettings } from "@/lib/settings";
import { sanitizeOrderForRole } from "@/lib/security";
import { invalidateCatalogCache } from "@/lib/catalog";
import { getResolvedUserTier } from "@/lib/voucher-eligibility";
import { LOYALTY_TIER_MAP } from "@/lib/loyalty";
import {
  formatVnd,
  getEffectiveUnitPrice,
  normalizeOrderQuantity,
  parseTierPrices,
} from "@/lib/text";
import { parseTimeline, type TimelineEvent } from "@/lib/order-workflow";
import {
  notifyLowStockTelegram,
  notifyOrderMergedTelegram,
} from "@/lib/telegram";

const LOCKED_INVOICE_STATUSES = new Set([
  "DRAFT_SENT",
  "CUSTOMER_CONFIRMED",
  "ISSUED",
]);

class MergeOrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "MergeOrderError";
    this.status = status;
  }
}

const mergeOrderSchema = z.object({
  note: z.string().max(400).optional().default(""),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().positive().max(100_000),
        note: z.string().max(200).optional().default(""),
      })
    )
    .min(1)
    .max(100),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const rl = await checkRateLimitPersistent(
      `order:merge:${user.id}`,
      15,
      60_000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút." },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = mergeOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Danh sách sản phẩm gộp thêm không hợp lệ." },
        { status: 400 }
      );
    }

    // Aggregate duplicate variantIds & sort deterministically to prevent PostgreSQL deadlocks
    const aggregatedMap = new Map<
      string,
      { variantId: string; quantity: number; notes: string[] }
    >();
    for (const rawItem of parsed.data.items) {
      const prev = aggregatedMap.get(rawItem.variantId);
      if (prev) {
        prev.quantity += rawItem.quantity;
        if (rawItem.note.trim()) prev.notes.push(rawItem.note.trim());
      } else {
        aggregatedMap.set(rawItem.variantId, {
          variantId: rawItem.variantId,
          quantity: rawItem.quantity,
          notes: rawItem.note.trim() ? [rawItem.note.trim()] : [],
        });
      }
    }
    const aggregatedItems = Array.from(aggregatedMap.values()).sort((a, b) =>
      a.variantId.localeCompare(b.variantId)
    );

    const settings = await getWholesaleSettings();
    const lowStockThreshold = Math.max(1, settings.lowStockThreshold ?? 10);
    const userTierKey = await getResolvedUserTier(user.id);
    const tierMeta = LOYALTY_TIER_MAP[userTierKey];
    const lowStockAlerts: Array<{
      sku: string;
      productName: string;
      stockQty: number;
    }> = [];

    const result = await prisma.$transaction(async (tx) => {
      // Acquire exclusive row lock on Order to serialize concurrent merges, edits, or cancellations
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!order || order.userId !== user.id) {
        throw new MergeOrderError("Không tìm thấy đơn hàng để gộp.", 404);
      }

      if (order.status !== "PENDING" && order.status !== "CONFIRMED") {
        throw new MergeOrderError(
          "Đơn hàng đã chuyển sang đóng gói/giao hàng hoặc đã kết thúc nên không thể gộp thêm. Vui lòng tạo đơn mới.",
          409
        );
      }

      if (LOCKED_INVOICE_STATUSES.has(order.invoiceStatus)) {
        throw new MergeOrderError(
          "Đơn hàng đã có bản nháp hoặc đã xuất hóa đơn VAT nên không thể tự gộp thêm. Vui lòng tạo đơn mới hoặc liên hệ Admin.",
          409
        );
      }

      const variantIds = aggregatedItems.map((i) => i.variantId);
      const dbVariants = await tx.productVariant.findMany({
        where: { id: { in: variantIds }, isActive: true },
        include: { product: true },
      });
      const variantMap = new Map(dbVariants.map((v) => [v.id, v]));

      const existingItemByVariantId = new Map(
        order.items
          .filter((it) => Boolean(it.variantId))
          .map((it) => [it.variantId as string, it])
      );

      let addedUnits = 0;
      let addedValue = 0;
      const addedSummaryParts: string[] = [];

      for (const reqItem of aggregatedItems) {
        const v = variantMap.get(reqItem.variantId);
        if (!v || !v.product.isActive) {
          throw new MergeOrderError(
            "Một số sản phẩm không tồn tại hoặc đã ngừng kinh doanh.",
            400
          );
        }

        if (v.stockQty <= 0) {
          throw new MergeOrderError(
            `SKU ${v.sku} vừa hết hàng trong kho.`,
            400
          );
        }

        const normalizedQty = normalizeOrderQuantity(
          reqItem.quantity,
          v.moq,
          v.packSize
        );
        const qtyToAdd =
          reqItem.quantity <= v.stockQty && normalizedQty > v.stockQty
            ? v.stockQty
            : normalizedQty;

        if (qtyToAdd > v.stockQty) {
          throw new MergeOrderError(
            `SKU ${v.sku} chỉ còn ${v.stockQty} ${v.packUnit} trong kho (bạn đặt thêm ${qtyToAdd}).`,
            400
          );
        }

        // Atomic stock deduction guard
        const decRes = await tx.productVariant.updateMany({
          where: { id: v.id, isActive: true, stockQty: { gte: qtyToAdd } },
          data: { stockQty: { decrement: qtyToAdd } },
        });
        if (decRes.count === 0) {
          throw new MergeOrderError(
            `SKU ${v.sku} không đủ tồn kho do có đại lý khác vừa đặt.`,
            409
          );
        }

        const refreshedVar = await tx.productVariant.findUnique({
          where: { id: v.id },
          select: { stockQty: true },
        });
        const remainingStock = refreshedVar?.stockQty ?? 0;
        const nextStockStatus =
          remainingStock <= 0
            ? "OUT_OF_STOCK"
            : remainingStock <= lowStockThreshold
            ? "LOW_STOCK"
            : "IN_STOCK";
        await tx.productVariant.update({
          where: { id: v.id },
          data: { stockStatus: nextStockStatus },
        });

        if (remainingStock <= lowStockThreshold) {
          lowStockAlerts.push({
            sku: v.sku,
            productName: v.product.name,
            stockQty: remainingStock,
          });
        }

        const tiers = parseTierPrices(v.tierPricesJson);
        const existingItem = existingItemByVariantId.get(v.id);
        const incomingNote = reqItem.notes.join("; ").slice(0, 200);

        if (existingItem) {
          const newQty = existingItem.quantity + qtyToAdd;
          const calculatedTierPrice = getEffectiveUnitPrice(
            v.wholesalePrice,
            tiers,
            newQty
          );
          // Never override an Admin-discounted unitPrice upward when merging more quantity
          const newUnitPrice = Math.min(
            existingItem.unitPrice,
            calculatedTierPrice
          );
          const newLineTotal = newUnitPrice * newQty;
          const mergedNote = [existingItem.note, incomingNote]
            .filter(Boolean)
            .join(" | ")
            .slice(0, 200);

          await tx.orderItem.update({
            where: { id: existingItem.id },
            data: {
              quantity: newQty,
              unitPrice: newUnitPrice,
              lineTotal: newLineTotal,
              note: mergedNote,
            },
          });

          addedValue += Math.max(0, newLineTotal - existingItem.lineTotal);
        } else {
          const unitPrice = getEffectiveUnitPrice(
            v.wholesalePrice,
            tiers,
            qtyToAdd
          );
          const lineTotal = unitPrice * qtyToAdd;

          await tx.orderItem.create({
            data: {
              orderId: order.id,
              variantId: v.id,
              sku: v.sku,
              productName: v.product.name,
              variantName: v.variantName,
              imageUrl: v.imageUrl || v.product.imageUrl,
              packUnit: v.packUnit,
              quantity: qtyToAdd,
              unitPrice,
              unitCost: v.costPrice || 0,
              lineTotal,
              note: incomingNote,
            },
          });

          addedValue += lineTotal;
        }

        addedUnits += qtyToAdd;
        addedSummaryParts.push(`${v.sku} ×${qtyToAdd}`);
      }

      // Recalculate order totals safely
      const allItems = await tx.orderItem.findMany({
        where: { orderId: order.id },
      });
      if (allItems.length > 200) {
        throw new MergeOrderError(
          "Mỗi đơn hàng hỗ trợ tối đa 200 dòng sản phẩm. Vui lòng tạo đơn mới cho phần hàng vượt quá.",
          400
        );
      }
      const newSubtotal = allItems.reduce((sum, it) => sum + it.lineTotal, 0);
      if (newSubtotal > 2_000_000_000) {
        throw new MergeOrderError(
          "Tổng giá trị đơn sau khi gộp vượt giới hạn 2 tỷ VNĐ. Vui lòng tạo đơn riêng.",
          400
        );
      }

      const addedTierDiscount =
        tierMeta && tierMeta.discountPercent > 0 && addedValue > 0
          ? Math.round((addedValue * tierMeta.discountPercent) / 100)
          : 0;
      const nextDiscountAmount = Math.min(
        newSubtotal,
        order.discountAmount + addedTierDiscount
      );

      const newTotalAmount = Math.max(
        0,
        newSubtotal - nextDiscountAmount + order.shippingFee
      );

      // If original order was already marked PAID, preserve the paid amount as depositAmount
      // and move the new balance into codAmount with DEPOSIT_PAID status so accounting never loses track.
      let nextDepositAmount = order.depositAmount;
      let nextPaymentStatus = order.paymentStatus;
      let newCodAmount = Math.max(0, newTotalAmount - order.depositAmount);

      if (order.paymentStatus === "PAID") {
        if (newTotalAmount > order.totalAmount) {
          nextDepositAmount = Math.max(order.depositAmount, order.totalAmount);
          nextPaymentStatus = "DEPOSIT_PAID";
          newCodAmount = Math.max(0, newTotalAmount - nextDepositAmount);
        } else {
          newCodAmount = 0;
        }
      }

      const timeline = parseTimeline(order.timelineJson);
      const addedSummary = addedSummaryParts.join(", ");
      const mergeNoteText = parsed.data.note.trim();
      const newEvent: TimelineEvent = {
        status: order.status,
        label: `Khách đặt bổ sung & gộp thêm ${addedUnits} sản phẩm vào đơn`,
        at: new Date().toISOString(),
        actor: user.shopName || user.fullName,
        note: [
          `Gộp thêm: ${addedSummary} (+${formatVnd(addedValue)})`,
          addedTierDiscount > 0 && tierMeta
            ? `Chiết khấu ${tierMeta.label} (-${tierMeta.discountPercent}% = -${formatVnd(addedTierDiscount)})`
            : "",
          mergeNoteText ? `Ghi chú: ${mergeNoteText}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };

      const nextOrderNote = mergeNoteText
        ? [order.note, `[Gộp đơn] ${mergeNoteText}`]
            .filter(Boolean)
            .join(" | ")
            .slice(0, 500)
        : order.note;

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          subtotal: newSubtotal,
          discountAmount: nextDiscountAmount,
          totalAmount: newTotalAmount,
          depositAmount: nextDepositAmount,
          paymentStatus: nextPaymentStatus,
          codAmount: newCodAmount,
          note: nextOrderNote,
          timelineJson: JSON.stringify([...timeline, newEvent]),
        },
        include: { items: true },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          title: `Đã gộp thêm hàng vào đơn ${order.orderCode}`,
          message: `Bổ sung ${addedUnits} sản phẩm (+${formatVnd(addedValue)}). Tổng đơn mới: ${formatVnd(newTotalAmount)}.`,
          type: "ORDER",
          linkUrl: `/orders/${order.id}`,
        },
      });

      // Atomically clear server-synced cart so merged items never resurrect on other devices
      await tx.userCart.deleteMany({ where: { userId: user.id } });

      return {
        order: updatedOrder,
        addedUnits,
        addedValue,
        addedSummary,
      };
    });

    // Invalidate catalog cache so updated stock reflects immediately
    invalidateCatalogCache();

    // Background Telegram notifications for Admin
    after(async () => {
      await notifyOrderMergedTelegram({
        orderCode: result.order.orderCode,
        customerName: user.fullName,
        shopName: user.shopName,
        phone: result.order.zaloPhone || result.order.shippingPhone,
        addedUnits: result.addedUnits,
        addedValue: result.addedValue,
        newTotalAmount: result.order.totalAmount,
        addedSummary: result.addedSummary,
        ownerAdminId: result.order.ownerAdminId,
        ownerAdminTag: result.order.ownerAdminTag || undefined,
      });
      if (lowStockAlerts.length > 0) {
        await notifyLowStockTelegram(lowStockAlerts);
      }
    });

    return NextResponse.json({
      order: sanitizeOrderForRole(result.order, user.role),
      addedUnits: result.addedUnits,
      addedValue: result.addedValue,
    });
  } catch (err) {
    if (err instanceof MergeOrderError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/orders/[id]/merge error:", err);
    return NextResponse.json(
      { error: "Không thể gộp sản phẩm vào đơn hàng" },
      { status: 500 }
    );
  }
}
