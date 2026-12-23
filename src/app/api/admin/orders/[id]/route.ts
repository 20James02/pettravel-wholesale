import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasUserPermission } from "@/lib/rbac";
import { canMutateOrder } from "@/lib/admin-scope";
import { getClientMeta, isSafeMediaUrl, sanitizeOrderForRole } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";
import { notifyOrderCancelledTelegram } from "@/lib/telegram";
import { deliverWebhookToPartner } from "@/lib/dropship";
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  computeDepositAndCod,
  parseTimeline,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type TimelineEvent,
} from "@/lib/order-workflow";

const updateOrderSchema = z.object({
  status: z
    .enum(["PENDING", "CONFIRMED", "PACKING", "SHIPPED", "COMPLETED", "CANCELLED"])
    .optional(),
  paymentStatus: z
    .enum(["UNPAID", "AWAITING_CONFIRMATION", "DEPOSIT_PAID", "PAID"])
    .optional(),
  shippingMethod: z.enum(["DELIVERY", "BUS_CARGO"]).optional(),
  shippingConfirmedByAdmin: z.boolean().optional(),
  depositAmount: z.number().int().min(0).max(1_000_000_000).optional(),
  shippingName: z.string().trim().min(1).max(120).optional(),
  shippingPhone: z.string().trim().min(6).max(30).optional(),
  zaloPhone: z.string().trim().max(30).optional(),
  shippingAddress: z.string().trim().min(2).max(350).optional(),
  trackingNote: z.string().max(300).optional(),
  shippingFee: z.number().int().min(0).max(100_000_000).optional(),
  discountAmount: z.number().int().min(0).max(1_000_000_000).optional(),
  note: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().nullable().optional(),
        sku: z.string().min(1),
        productName: z.string().min(1),
        variantName: z.string().min(1),
        imageUrl: z.string().max(500).optional().default(""),
        packUnit: z.string().default("Cái"),
        quantity: z.number().int().positive().max(100_000),
        unitPrice: z.number().int().min(0).max(500_000_000),
        note: z.string().max(200).optional().default(""),
      })
    )
    .min(1)
    .max(200)
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const canEditOrder = hasUserPermission(user, "orders:edit");
    const canConfirmPayment = hasUserPermission(user, "orders:confirm_payment");
    if (!canEditOrder && !canConfirmPayment) {
      return NextResponse.json(
        { error: "Bạn không có quyền thực hiện thao tác này" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dữ liệu cập nhật không hợp lệ" }, { status: 400 });
    }

    // Callers with ONLY orders:confirm_payment (e.g. ACCOUNTANT) may only update paymentStatus / depositAmount
    if (!canEditOrder) {
      const triesNonPaymentEdit =
        parsed.data.status !== undefined ||
        parsed.data.shippingMethod !== undefined ||
        parsed.data.shippingConfirmedByAdmin !== undefined ||
        parsed.data.shippingName !== undefined ||
        parsed.data.shippingPhone !== undefined ||
        parsed.data.zaloPhone !== undefined ||
        parsed.data.shippingAddress !== undefined ||
        parsed.data.trackingNote !== undefined ||
        parsed.data.shippingFee !== undefined ||
        parsed.data.discountAmount !== undefined ||
        parsed.data.note !== undefined ||
        parsed.data.items !== undefined;
      if (triesNonPaymentEdit) {
        return NextResponse.json(
          {
            error:
              "Vai trò của bạn chỉ có quyền xác nhận đặt cọc / thanh toán, không có quyền chỉnh sửa thông tin đơn hàng",
          },
          { status: 403 }
        );
      }
    }

    if (
      parsed.data.paymentStatus !== undefined &&
      !canConfirmPayment
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền xác nhận/thay đổi trạng thái thanh toán" },
        { status: 403 }
      );
    }

    if (
      parsed.data.items &&
      parsed.data.items.some((it) => it.imageUrl && !isSafeMediaUrl(it.imageUrl))
    ) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh sản phẩm trong đơn không hợp lệ" },
        { status: 400 }
      );
    }

    const existing = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
    }

    // Strict Rule A1: Only the Admin owning this order's branch (and their staff) may mutate it
    if (!canMutateOrder(user, existing)) {
      return NextResponse.json(
        {
          error: existing.ownerAdminTag
            ? `Đơn hàng này thuộc quyền xử lý của nhánh [${existing.ownerAdminTag}]. Bạn chỉ có quyền xem để đối soát minh bạch.`
            : "Đơn hàng này không thuộc nhánh của bạn, bạn chỉ có quyền xem.",
        },
        { status: 403 }
      );
    }

    if (
      parsed.data.depositAmount !== undefined &&
      parsed.data.depositAmount !== existing.depositAmount &&
      !hasUserPermission(user, "orders:confirm_payment")
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền thay đổi số tiền đặt cọc của đơn hàng" },
        { status: 403 }
      );
    }

    if (user.role === "WAREHOUSE_STAFF") {
      const changedDiscount =
        parsed.data.discountAmount !== undefined &&
        parsed.data.discountAmount !== existing.discountAmount;
      const changedShippingFee =
        parsed.data.shippingFee !== undefined &&
        parsed.data.shippingFee !== existing.shippingFee;
      let changedItems = false;
      if (parsed.data.items !== undefined) {
        if (parsed.data.items.length !== existing.items.length) {
          changedItems = true;
        } else {
          const existingBySkuQty = new Map(
            existing.items.map((it) => [
              `${it.variantId || ""}:${it.sku}`,
              `${it.quantity}:${it.unitPrice}`,
            ])
          );
          for (const inc of parsed.data.items) {
            const key = `${inc.variantId || ""}:${inc.sku}`;
            if (existingBySkuQty.get(key) !== `${inc.quantity}:${inc.unitPrice}`) {
              changedItems = true;
              break;
            }
          }
        }
      }
      const changedCustomerContact =
        (parsed.data.shippingName !== undefined &&
          parsed.data.shippingName !== existing.shippingName) ||
        (parsed.data.shippingPhone !== undefined &&
          parsed.data.shippingPhone !== existing.shippingPhone) ||
        (parsed.data.zaloPhone !== undefined &&
          parsed.data.zaloPhone !== existing.zaloPhone) ||
        (parsed.data.shippingAddress !== undefined &&
          parsed.data.shippingAddress !== existing.shippingAddress);
      if (changedDiscount || changedShippingFee || changedItems || changedCustomerContact) {
        return NextResponse.json(
          {
            error:
              "Thủ kho chỉ có quyền cập nhật trạng thái đóng gói, hình thức giao hàng và mã vận đơn",
          },
          { status: 403 }
        );
      }
      // Prevent unnecessary item delete/recreate for warehouse status updates
      parsed.data.items = undefined;
    }

    // CANCELLED is a terminal state: prevent reviving or editing items without re-deducting stock
    if (
      existing.status === "CANCELLED" &&
      ((parsed.data.status && parsed.data.status !== "CANCELLED") ||
        parsed.data.items !== undefined)
    ) {
      return NextResponse.json(
        {
          error:
            "Đơn hàng đã hủy không thể khôi phục hoặc chỉnh sửa sản phẩm; vui lòng tạo đơn mới",
        },
        { status: 400 }
      );
    }

    const timeline = parseTimeline(existing.timelineJson);
    const eventsToAdd: TimelineEvent[] = [];
    const nowIso = new Date().toISOString();

    if (parsed.data.paymentStatus && parsed.data.paymentStatus !== existing.paymentStatus) {
      const pMeta = PAYMENT_STATUS_META[parsed.data.paymentStatus as PaymentStatus];
      eventsToAdd.push({
        status: parsed.data.status || existing.status,
        label: `Cập nhật thanh toán: ${pMeta.label}`,
        at: nowIso,
        actor: user.fullName,
      });
    }

    if (parsed.data.status && parsed.data.status !== existing.status) {
      const sMeta = ORDER_STATUS_META[parsed.data.status as OrderStatus];
      eventsToAdd.push({
        status: parsed.data.status,
        label: `Chuyển trạng thái đơn: ${sMeta.label}`,
        at: nowIso,
        actor: user.fullName,
        note: parsed.data.trackingNote || undefined,
      });
    } else if (
      parsed.data.trackingNote !== undefined &&
      parsed.data.trackingNote !== existing.trackingNote
    ) {
      eventsToAdd.push({
        status: existing.status,
        label: "Cập nhật thông tin vận chuyển / chành xe",
        at: nowIso,
        actor: user.fullName,
        note: parsed.data.trackingNote,
      });
    }

    const contactChanges: string[] = [];
    if (
      parsed.data.shippingName !== undefined &&
      parsed.data.shippingName !== existing.shippingName
    ) {
      contactChanges.push(`Người nhận: ${parsed.data.shippingName}`);
    }
    if (
      parsed.data.shippingPhone !== undefined &&
      parsed.data.shippingPhone !== existing.shippingPhone
    ) {
      contactChanges.push(`SĐT nhận hàng: ${parsed.data.shippingPhone}`);
    }
    if (
      parsed.data.zaloPhone !== undefined &&
      parsed.data.zaloPhone !== existing.zaloPhone
    ) {
      contactChanges.push(`SĐT Zalo: ${parsed.data.zaloPhone || "(trống)"}`);
    }
    if (
      parsed.data.shippingAddress !== undefined &&
      parsed.data.shippingAddress !== existing.shippingAddress
    ) {
      contactChanges.push(`Địa chỉ: ${parsed.data.shippingAddress}`);
    }
    if (contactChanges.length > 0) {
      eventsToAdd.push({
        status: parsed.data.status || existing.status,
        label: "Admin cập nhật thông tin giao hàng / liên hệ",
        at: nowIso,
        actor: user.fullName,
        note: contactChanges.join(" · "),
      });
    }

    const hasCommercialEdit =
      parsed.data.items !== undefined ||
      parsed.data.shippingFee !== undefined ||
      parsed.data.discountAmount !== undefined ||
      parsed.data.depositAmount !== undefined ||
      parsed.data.shippingMethod !== undefined ||
      parsed.data.shippingConfirmedByAdmin === true;

    if (
      parsed.data.shippingMethod &&
      parsed.data.shippingMethod !== existing.shippingMethod
    ) {
      eventsToAdd.push({
        status: parsed.data.status || existing.status,
        label: `Admin xác nhận vận chuyển: ${
          parsed.data.shippingMethod === "BUS_CARGO"
            ? "Gửi chành xe"
            : "Giao hàng tận nơi"
        }`,
        at: nowIso,
        actor: user.fullName,
        note: parsed.data.trackingNote || undefined,
      });
    }

    if (hasCommercialEdit) {
      eventsToAdd.push({
        status: parsed.data.status || existing.status,
        label: "Admin đã xác nhận thông tin đơn hàng sau khi liên hệ khách",
        at: nowIso,
        actor: user.fullName,
        note:
          parsed.data.note ||
          "Đã chốt tiền cọc, tổng tiền thanh toán & hình thức vận chuyển",
      });
    }

    const shouldRestoreAllStock =
      parsed.data.status === "CANCELLED" && existing.status !== "CANCELLED";

    const updated = await prisma.$transaction(async (tx) => {
      // Acquire exclusive row lock on Order to serialize concurrent edits/cancellations
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;

      if (shouldRestoreAllStock) {
        // Atomically claim non-CANCELLED -> CANCELLED to prevent double stock/voucher restoration
        const claimed = await tx.order.updateMany({
          where: { id, status: { not: "CANCELLED" } },
          data: { status: "CANCELLED" },
        });
        if (claimed.count !== 1) {
          throw new Error(
            "ORDER_ALREADY_CANCELLED:Đơn hàng này đã được hủy trước đó"
          );
        }

        const freshItems = await tx.orderItem.findMany({
          where: { orderId: id },
        });
        for (const item of freshItems) {
          if (!item.variantId) continue;
          const inc = await tx.productVariant.updateMany({
            where: { id: item.variantId },
            data: { stockQty: { increment: item.quantity } },
          });
          if (inc.count > 0) {
            const v = await tx.productVariant.findUnique({
              where: { id: item.variantId },
              select: { stockQty: true },
            });
            if (v) {
              await tx.productVariant.update({
                where: { id: item.variantId },
                data: {
                  stockStatus: v.stockQty <= 10 ? "LOW_STOCK" : "IN_STOCK",
                },
              });
            }
          }
        }
        if (existing.voucherCode) {
          await tx.voucher.updateMany({
            where: { code: existing.voucherCode, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }
      }

      let subtotal = existing.subtotal;
      const shippingFee = parsed.data.shippingFee ?? existing.shippingFee;
      const discountAmount = parsed.data.discountAmount ?? existing.discountAmount;

      if (parsed.data.items && !shouldRestoreAllStock) {
        const txOrder = await tx.order.findUnique({
          where: { id },
          include: { items: true },
        });
        if (!txOrder || txOrder.status === "CANCELLED") {
          throw new Error(
            "CONCURRENT_CANCELLED:Đơn hàng vừa bị hủy bởi thao tác khác, không thể chỉnh sửa sản phẩm."
          );
        }

        // Preserve snapshotted unitCost from existing items & load costPrice for any new variants
        const oldCostByVariantId = new Map<string, number>();
        const oldCostBySku = new Map<string, number>();
        const oldMetaByVariantId = new Map<
          string,
          { productName: string; variantName: string; packUnit: string }
        >();
        for (const oi of txOrder.items) {
          if (oi.variantId) {
            oldMetaByVariantId.set(oi.variantId, {
              productName: oi.productName,
              variantName: oi.variantName,
              packUnit: oi.packUnit,
            });
            if (oi.unitCost > 0) {
              oldCostByVariantId.set(oi.variantId, oi.unitCost);
            }
          }
          if (oi.sku && oi.unitCost > 0) {
            oldCostBySku.set(oi.sku, oi.unitCost);
          }
        }
        const incomingVariantIds = Array.from(
          new Set(
            parsed.data.items
              .map((i) => i.variantId)
              .filter((vid): vid is string => Boolean(vid))
          )
        );
        const variantCostMap = new Map<string, number>();
        const canonicalVariantMeta = new Map<
          string,
          { productName: string; variantName: string; packUnit: string }
        >();
        if (incomingVariantIds.length > 0) {
          const vs = await tx.productVariant.findMany({
            where: { id: { in: incomingVariantIds } },
            select: {
              id: true,
              costPrice: true,
              variantName: true,
              packUnit: true,
              product: { select: { name: true } },
            },
          });
          for (const v of vs) {
            variantCostMap.set(v.id, v.costPrice ?? 0);
            canonicalVariantMeta.set(v.id, {
              productName: v.product.name,
              variantName: v.variantName,
              packUnit: v.packUnit,
            });
          }
        }

        // Compute stock delta per variantId using fresh txOrder.items
        const oldQtyMap = new Map<string, number>();
        for (const oldItem of txOrder.items) {
          if (oldItem.variantId) {
            oldQtyMap.set(
              oldItem.variantId,
              (oldQtyMap.get(oldItem.variantId) ?? 0) + oldItem.quantity
            );
          }
        }
        const newQtyMap = new Map<string, number>();
        for (const newItem of parsed.data.items) {
          if (newItem.variantId) {
            newQtyMap.set(
              newItem.variantId,
              (newQtyMap.get(newItem.variantId) ?? 0) + newItem.quantity
            );
          }
        }

        const allVariantIds = new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]);
        for (const vid of allVariantIds) {
          const delta = (newQtyMap.get(vid) ?? 0) - (oldQtyMap.get(vid) ?? 0);
          if (delta > 0) {
            // Atomic conditional stock decrement prevents negative stock & cancellation over-restock drift
            const dec = await tx.productVariant.updateMany({
              where: { id: vid, stockQty: { gte: delta } },
              data: { stockQty: { decrement: delta } },
            });
            if (dec.count === 0) {
              const info = await tx.productVariant.findUnique({
                where: { id: vid },
                select: { sku: true, stockQty: true },
              });
              throw new Error(
                `INSUFFICIENT_STOCK:SKU ${info?.sku || vid} chỉ còn ${info?.stockQty ?? 0} trong kho, không đủ để tăng thêm ${delta}`
              );
            }
            const after = await tx.productVariant.findUnique({
              where: { id: vid },
              select: { stockQty: true },
            });
            if (after) {
              await tx.productVariant.update({
                where: { id: vid },
                data: {
                  stockStatus:
                    after.stockQty <= 0
                      ? "OUT_OF_STOCK"
                      : after.stockQty < 10
                        ? "LOW_STOCK"
                        : "IN_STOCK",
                },
              });
            }
          } else if (delta < 0) {
            const inc = await tx.productVariant.updateMany({
              where: { id: vid },
              data: { stockQty: { increment: Math.abs(delta) } },
            });
            if (inc.count > 0) {
              const v = await tx.productVariant.findUnique({
                where: { id: vid },
                select: { stockQty: true },
              });
              if (v) {
                await tx.productVariant.update({
                  where: { id: vid },
                  data: {
                    stockStatus:
                      v.stockQty <= 0
                        ? "OUT_OF_STOCK"
                        : v.stockQty <= 10
                          ? "LOW_STOCK"
                          : "IN_STOCK",
                  },
                });
              }
            }
          }
        }

        await tx.orderItem.deleteMany({ where: { orderId: id } });
        const createdItems = parsed.data.items.map((item) => {
          const preservedCost =
            (item.variantId ? oldCostByVariantId.get(item.variantId) : undefined) ??
            oldCostBySku.get(item.sku) ??
            (item.variantId ? variantCostMap.get(item.variantId) : undefined) ??
            0;
          const canon = item.variantId
            ? canonicalVariantMeta.get(item.variantId) ||
              oldMetaByVariantId.get(item.variantId)
            : undefined;
          return {
            orderId: id,
            variantId: item.variantId || null,
            sku: item.sku,
            productName: canon?.productName || item.productName,
            variantName: canon?.variantName || item.variantName,
            imageUrl: item.imageUrl || "",
            packUnit: canon?.packUnit || item.packUnit,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: preservedCost,
            lineTotal: item.quantity * item.unitPrice,
            note: item.note || "",
          };
        });
        await tx.orderItem.createMany({ data: createdItems });
        subtotal = createdItems.reduce((sum, i) => sum + i.lineTotal, 0);
        if (subtotal > 2_000_000_000) {
          throw new Error(
            "INSUFFICIENT_STOCK:Tổng giá trị đơn vượt giới hạn cho phép trên 1 đơn (2 tỷ VNĐ). Vui lòng tách đơn."
          );
        }
      }

      const clampedDiscount = Math.min(subtotal, Math.max(0, discountAmount));
      const totalAmount = Math.max(0, subtotal - clampedDiscount + shippingFee);
      const effectivePaymentStatus =
        parsed.data.paymentStatus ?? existing.paymentStatus;
      const depositAmount =
        parsed.data.depositAmount !== undefined
          ? Math.min(totalAmount, Math.max(0, parsed.data.depositAmount))
          : Math.min(totalAmount, Math.max(0, existing.depositAmount));
      const codAmount =
        effectivePaymentStatus === "PAID"
          ? 0
          : Math.max(0, totalAmount - depositAmount);

      const isAdminConfirming =
        parsed.data.shippingConfirmedByAdmin === true ||
        parsed.data.status === "CONFIRMED" ||
        hasCommercialEdit;

      if (!shouldRestoreAllStock && existing.status !== "CANCELLED") {
        const guard = await tx.order.findUnique({
          where: { id },
          select: { status: true },
        });
        if (!guard || guard.status === "CANCELLED") {
          throw new Error(
            "CONCURRENT_CANCELLED:Đơn hàng đã bị hủy trước đó, không thể cập nhật."
          );
        }
      }

      const updatedOrder = await tx.order.update({
        where: { id },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.paymentStatus
            ? { paymentStatus: parsed.data.paymentStatus }
            : {}),
          ...(parsed.data.shippingMethod
            ? { shippingMethod: parsed.data.shippingMethod }
            : {}),
          ...(parsed.data.shippingName !== undefined
            ? { shippingName: parsed.data.shippingName }
            : {}),
          ...(parsed.data.shippingPhone !== undefined
            ? { shippingPhone: parsed.data.shippingPhone }
            : {}),
          ...(parsed.data.zaloPhone !== undefined
            ? { zaloPhone: parsed.data.zaloPhone }
            : {}),
          ...(parsed.data.shippingAddress !== undefined
            ? { shippingAddress: parsed.data.shippingAddress }
            : {}),
          ...(parsed.data.trackingNote !== undefined
            ? { trackingNote: parsed.data.trackingNote }
            : {}),
          ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
          ...(isAdminConfirming
            ? {
                shippingConfirmedByAdmin: true,
                adminConfirmedAt: new Date(),
                adminConfirmedById: user.id,
              }
            : {}),
          subtotal,
          shippingFee,
          discountAmount,
          totalAmount,
          depositAmount,
          codAmount,
          timelineJson: JSON.stringify([...timeline, ...eventsToAdd]),
        },
        include: { items: true },
      });

      // Auto-sync edited delivery/contact fields back to the customer's User profile
      if (existing.userId && contactChanges.length > 0) {
        const profilePatch: Record<string, string> = {};
        if (parsed.data.shippingName !== undefined && parsed.data.shippingName.trim()) {
          profilePatch.shippingName = parsed.data.shippingName.trim();
        }
        if (parsed.data.shippingPhone !== undefined && parsed.data.shippingPhone.trim()) {
          profilePatch.shippingPhone = parsed.data.shippingPhone.trim();
        }
        if (parsed.data.zaloPhone !== undefined) {
          profilePatch.zaloPhone = parsed.data.zaloPhone.trim();
        }
        if (parsed.data.shippingAddress !== undefined && parsed.data.shippingAddress.trim()) {
          profilePatch.address = parsed.data.shippingAddress.trim();
        }
        if (Object.keys(profilePatch).length > 0) {
          await tx.user.update({
            where: { id: existing.userId },
            data: profilePatch,
          });
        }
      }

      return updatedOrder;
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: user.id,
      targetUserId: existing.userId,
      action: shouldRestoreAllStock
        ? "ADMIN_CANCELLED_ORDER"
        : hasCommercialEdit
          ? "ORDER_ADMIN_CONFIRMED"
          : "ADMIN_UPDATED_ORDER",
      ipAddress,
      userAgent,
      metadata: {
        orderId: existing.id,
        orderCode: existing.orderCode,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        shippingMethod: updated.shippingMethod,
        depositAmount: updated.depositAmount,
        totalAmount: updated.totalAmount,
      },
    });

    if (shouldRestoreAllStock) {
      // Reverse Dropship Partner debt ledger when Admin cancels a DROPSHIP_API order
      if (existing.source === "DROPSHIP_API" && existing.dropshipPartnerId) {
        await prisma
          .$transaction(async (tx) => {
            const p = await tx.dropshipPartner.update({
              where: { id: existing.dropshipPartnerId! },
              data: {
                debtBalance: { decrement: existing.totalAmount },
                totalOrderedAmount: { decrement: existing.totalAmount },
              },
              select: { debtBalance: true },
            });
            await tx.dropshipDebtLedger.create({
              data: {
                partnerId: existing.dropshipPartnerId!,
                orderId: existing.id,
                type: "ORDER_CANCEL_REFUND",
                amount: -existing.totalAmount,
                balanceAfter: p.debtBalance,
                referenceCode: existing.orderCode,
                note: `Admin ${user.fullName} hủy đơn Dropship ${existing.orderCode}`,
                actorUserId: user.id,
              },
            });
          })
          .catch((e) => console.error("Dropship debt refund error:", e));
      }

      after(async () => {
        await notifyOrderCancelledTelegram({
          orderCode: existing.orderCode,
          cancelledBy: `${user.fullName} (Admin)`,
          totalAmount: existing.totalAmount,
          reason: parsed.data.note || undefined,
          ownerAdminId: existing.ownerAdminId,
          ownerAdminTag: existing.ownerAdminTag || undefined,
        });
      });
    }

    // Sync Dropship Partner debt ledger when Admin edits totalAmount of an active DROPSHIP_API order
    if (
      !shouldRestoreAllStock &&
      existing.status !== "CANCELLED" &&
      existing.source === "DROPSHIP_API" &&
      existing.dropshipPartnerId &&
      updated.totalAmount !== existing.totalAmount
    ) {
      const debtDelta = updated.totalAmount - existing.totalAmount;
      await prisma
        .$transaction(async (tx) => {
          const p = await tx.dropshipPartner.update({
            where: { id: existing.dropshipPartnerId! },
            data: {
              debtBalance: { increment: debtDelta },
              totalOrderedAmount: { increment: debtDelta },
            },
            select: { debtBalance: true },
          });
          await tx.dropshipDebtLedger.create({
            data: {
              partnerId: existing.dropshipPartnerId!,
              orderId: existing.id,
              type: "MANUAL_ADJUSTMENT",
              amount: debtDelta,
              balanceAfter: p.debtBalance,
              referenceCode: existing.orderCode,
              note: `Admin ${user.fullName} chỉnh sửa đơn ${existing.orderCode} (${existing.totalAmount.toLocaleString("vi-VN")}đ → ${updated.totalAmount.toLocaleString("vi-VN")}đ)`,
              actorUserId: user.id,
            },
          });
        })
        .catch((e) => console.error("Dropship debt edit sync error:", e));
    }

    // Push real-time order.status_changed webhook to Dropship Partner
    if (
      existing.source === "DROPSHIP_API" &&
      existing.dropshipPartnerId &&
      updated.status !== existing.status
    ) {
      const partnerId = existing.dropshipPartnerId;
      after(async () => {
        const partner = await prisma.dropshipPartner.findUnique({
          where: { id: partnerId },
          select: {
            id: true,
            status: true,
            webhookEnabled: true,
            webhookUrl: true,
            webhookSecret: true,
          },
        });
        if (partner && partner.status === "ACTIVE" && partner.webhookEnabled && partner.webhookUrl) {
          await deliverWebhookToPartner({
            partnerId: partner.id,
            endpointUrl: partner.webhookUrl,
            webhookSecret: partner.webhookSecret,
            eventType: "order.status_changed",
            data: {
              orderCode: updated.orderCode,
              externalOrderCode: updated.externalOrderCode,
              previousStatus: existing.status,
              status: updated.status,
              carrierName: updated.carrierName,
              trackingCode: updated.trackingCode,
              totalAmount: updated.totalAmount,
            },
          });
        }
      });
    }

    if (eventsToAdd.length > 0 && existing.userId) {
      await prisma.notification.create({
        data: {
          userId: existing.userId,
          title: `Cập nhật đơn hàng ${existing.orderCode}`,
          message: eventsToAdd.map((e) => e.label).join(" · "),
          type: "ORDER",
          linkUrl: `/orders/${existing.id}`,
        },
      });
    }

    return NextResponse.json({
      order: sanitizeOrderForRole(updated, user.role),
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_STOCK:")) {
      return NextResponse.json(
        { error: err.message.replace("INSUFFICIENT_STOCK:", "") },
        { status: 400 }
      );
    }
    if (
      err instanceof Error &&
      (err.message.startsWith("ORDER_ALREADY_CANCELLED:") ||
        err.message.startsWith("CONCURRENT_CANCELLED:"))
    ) {
      return NextResponse.json(
        {
          error: err.message
            .replace("ORDER_ALREADY_CANCELLED:", "")
            .replace("CONCURRENT_CANCELLED:", ""),
        },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/orders/[id] error:", err);
    return NextResponse.json({ error: "Không thể cập nhật đơn hàng" }, { status: 500 });
  }
}
