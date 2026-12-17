import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { hasUserPermission } from "@/lib/rbac";
import {
  canManageCustomer,
  getAdminOrderTagSnapshot,
  getEffectiveOwnerAdminId,
} from "@/lib/admin-scope";
import {
  generateOrderCode,
  getClientMeta,
  isValidContactPhone,
  isValidVnPhone,
  normalizeContactPhone,
  sanitizeOrderForRole,
} from "@/lib/security";
import { getWholesaleSettings } from "@/lib/settings";
import { recordAuditLog } from "@/lib/audit";
import {
  getEffectiveUnitPrice,
  parseTierPrices,
} from "@/lib/text";
import {
  computeDepositAndCod,
  type PaymentMethod,
  type TimelineEvent,
} from "@/lib/order-workflow";
import {
  notifyLowStockTelegram,
  notifyNewOrderTelegram,
} from "@/lib/telegram";

class OutOfStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutOfStockError";
  }
}

const adminCreateOrderSchema = z.object({
  phone: z.string().trim().min(8).max(25),
  shippingName: z.string().trim().max(120).optional().default(""),
  zaloPhone: z.string().trim().max(30).optional().default(""),
  shippingAddress: z.string().trim().max(300).optional().default(""),
  shippingMethod: z.enum(["DELIVERY", "BUS_CARGO"]).default("DELIVERY"),
  paymentMethod: z
    .enum(["DEPOSIT_300K", "BANK_TRANSFER", "COD"])
    .default("COD"),
  paymentStatus: z
    .enum(["UNPAID", "DEPOSIT_PAID", "PAID"])
    .default("UNPAID"),
  status: z
    .enum(["PENDING", "CONFIRMED", "PACKING", "SHIPPED", "COMPLETED"])
    .default("CONFIRMED"),
  shippingFee: z.number().int().min(0).max(50_000_000).default(0),
  discountAmount: z.number().int().min(0).max(500_000_000).default(0),
  note: z.string().trim().max(500).optional().default(""),
  countryCode: z.string().trim().max(8).optional(),
  contactChannel: z.enum(["ZALO", "WHATSAPP"]).optional(),
  orderLocale: z.string().trim().max(10).optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().positive().max(100_000),
        customUnitPrice: z.number().int().positive().max(500_000_000).optional(),
        note: z.string().max(200).optional().default(""),
      })
    )
    .min(1)
    .max(100),
});

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;
    const admin = auth.user;

    const body = await request.json();
    const parsed = adminCreateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Dữ liệu đơn hàng chưa hợp lệ",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (
      d.paymentStatus !== "UNPAID" &&
      !hasUserPermission(admin, "orders:confirm_payment")
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền xác nhận đặt cọc hoặc thanh toán khi tạo đơn" },
        { status: 403 }
      );
    }

    if (!isValidContactPhone(d.phone, "WHATSAPP")) {
      return NextResponse.json(
        { error: "Số điện thoại khách hàng không hợp lệ (VN: 09xxxxxxxx hoặc Quốc tế: +66...)" },
        { status: 400 }
      );
    }

    const isVn = isValidVnPhone(d.phone);
    const resolvedChannel = d.contactChannel || (isVn ? "ZALO" : "WHATSAPP");
    const resolvedCountry =
      (d.countryCode || (isVn ? "VN" : "INTL")).toUpperCase().slice(0, 8);
    const resolvedLocale = (d.orderLocale || (isVn ? "vi" : "en")).slice(0, 10);

    const normalizedPhone = normalizeContactPhone(d.phone);
    const normalizedZalo = d.zaloPhone
      ? normalizeContactPhone(d.zaloPhone)
      : normalizedPhone;

    const phoneCandidates = Array.from(
      new Set([
        normalizedPhone,
        normalizedPhone.replace(/^\+/, ""),
        d.phone.trim(),
      ])
    ).filter(Boolean);

    // Look up whether this phone already belongs to a registered CUSTOMER
    const matchedUser = await prisma.user.findFirst({
      where: { phone: { in: phoneCandidates } },
      select: {
        id: true,
        role: true,
        fullName: true,
        shopName: true,
        phone: true,
        zaloPhone: true,
        address: true,
        ownerAdminId: true,
      },
    });
    const linkedCustomer =
      matchedUser && matchedUser.role === "CUSTOMER" ? matchedUser : null;

    if (linkedCustomer && !canManageCustomer(admin, linkedCustomer)) {
      return NextResponse.json(
        {
          error:
            "Đại lý này thuộc quyền quản lý của Admin nhánh khác. Bạn không thể tạo đơn hộ đại lý của nhánh khác.",
        },
        { status: 403 }
      );
    }

    const orderOwnerAdminId =
      linkedCustomer?.ownerAdminId || getEffectiveOwnerAdminId(admin);
    const { ownerAdminTag, ownerAdminColor } = await getAdminOrderTagSnapshot(
      orderOwnerAdminId
    );

    const shippingName =
      d.shippingName.trim() ||
      linkedCustomer?.shopName ||
      linkedCustomer?.fullName ||
      `Khách ${normalizedPhone}`;
    const shippingAddress =
      d.shippingAddress.trim() ||
      linkedCustomer?.address ||
      "Liên hệ Zalo xác nhận địa chỉ";

    // Merge duplicate variantIds if submitted twice
    const mergedMap = new Map<
      string,
      { quantity: number; customUnitPrice?: number; notes: string[] }
    >();
    for (const item of d.items) {
      const existing = mergedMap.get(item.variantId);
      if (existing) {
        existing.quantity += item.quantity;
        if (item.customUnitPrice !== undefined) {
          existing.customUnitPrice = item.customUnitPrice;
        }
        if (item.note) existing.notes.push(item.note);
      } else {
        mergedMap.set(item.variantId, {
          quantity: item.quantity,
          customUnitPrice: item.customUnitPrice,
          notes: item.note ? [item.note] : [],
        });
      }
    }

    const variantIds = Array.from(mergedMap.keys());
    const dbVariants = await prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      include: { product: { select: { name: true, imageUrl: true } } },
    });
    const variantMap = new Map(dbVariants.map((v) => [v.id, v]));

    const orderItemsData: Array<{
      variantId: string;
      sku: string;
      productName: string;
      variantName: string;
      imageUrl: string;
      packUnit: string;
      quantity: number;
      unitPrice: number;
      unitCost: number;
      lineTotal: number;
      note: string;
    }> = [];

    for (const [vid, reqItem] of mergedMap.entries()) {
      const v = variantMap.get(vid);
      if (!v) {
        return NextResponse.json(
          { error: `Không tìm thấy biến thể sản phẩm (${vid})` },
          { status: 400 }
        );
      }
      if (v.stockQty < reqItem.quantity) {
        return NextResponse.json(
          {
            error: `SKU ${v.sku} chỉ còn ${v.stockQty} ${v.packUnit}, không đủ số lượng ${reqItem.quantity}`,
          },
          { status: 400 }
        );
      }
      const tiers = parseTierPrices(v.tierPricesJson);
      const unitPrice =
        reqItem.customUnitPrice !== undefined
          ? reqItem.customUnitPrice
          : getEffectiveUnitPrice(v.wholesalePrice, tiers, reqItem.quantity);
      const lineTotal = unitPrice * reqItem.quantity;

      orderItemsData.push({
        variantId: v.id,
        sku: v.sku,
        productName: v.product.name,
        variantName: v.variantName,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        quantity: reqItem.quantity,
        unitPrice,
        unitCost: v.costPrice || 0,
        lineTotal,
        note: reqItem.notes.join("; ").slice(0, 200),
      });
    }

    const subtotal = orderItemsData.reduce((s, it) => s + it.lineTotal, 0);
    const discountAmount = Math.min(subtotal, Math.max(0, d.discountAmount));
    const shippingFee = Math.max(0, d.shippingFee);
    const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);

    const settings = await getWholesaleSettings();
    const baseCalc = computeDepositAndCod(
      totalAmount,
      d.paymentMethod as PaymentMethod,
      false,
      settings.firstOrderDepositAmount
    );
    const depositAmount =
      d.paymentStatus === "PAID"
        ? totalAmount
        : d.paymentStatus === "DEPOSIT_PAID" && baseCalc.depositAmount === 0
          ? Math.min(totalAmount, settings.firstOrderDepositAmount)
          : baseCalc.depositAmount;
    const codAmount =
      d.paymentStatus === "PAID"
        ? 0
        : Math.max(0, totalAmount - depositAmount);

    const orderCode = generateOrderCode();
    const nowIso = new Date().toISOString();
    const initialTimeline: TimelineEvent[] = [
      {
        status: d.status,
        label: linkedCustomer
          ? `Admin tạo đơn hộ đại lý (${linkedCustomer.shopName})`
          : `Admin tạo đơn theo SĐT ${normalizedPhone} (chưa có tài khoản — sẽ tự động gắn khi tạo TK)`,
        at: nowIso,
        actor: admin.fullName,
      },
    ];

    const lowThreshold = Math.max(1, settings.lowStockThreshold || 10);

    const txResult = await prisma.$transaction(
      async (tx) => {
        const lowStockTriggered: Array<{
          sku: string;
          productName: string;
          stockQty: number;
        }> = [];

        for (const item of orderItemsData) {
          const dec = await tx.productVariant.updateMany({
            where: {
              id: item.variantId,
              isActive: true,
              stockQty: { gte: item.quantity },
            },
            data: { stockQty: { decrement: item.quantity } },
          });
          if (dec.count === 0) {
            throw new OutOfStockError(
              `SKU ${item.sku} không đủ tồn kho tại thời điểm tạo đơn`
            );
          }

          const current = await tx.productVariant.findUnique({
            where: { id: item.variantId },
            select: { stockQty: true },
          });
          if (current) {
            if (current.stockQty <= lowThreshold) {
              lowStockTriggered.push({
                sku: item.sku,
                productName: item.productName,
                stockQty: current.stockQty,
              });
            }
            const nextStatus =
              current.stockQty <= 0
                ? "OUT_OF_STOCK"
                : current.stockQty <= 10
                  ? "LOW_STOCK"
                  : undefined;
            if (nextStatus) {
              await tx.productVariant.update({
                where: { id: item.variantId },
                data: { stockStatus: nextStatus },
              });
            }
          }
        }

        const order = await tx.order.create({
          data: {
            orderCode,
            userId: linkedCustomer ? linkedCustomer.id : null,
            ownerAdminId: orderOwnerAdminId,
            ownerAdminTag,
            ownerAdminColor,
            assignedPhone: normalizedPhone,
            status: d.status,
            paymentMethod: d.paymentMethod,
            paymentStatus: d.paymentStatus,
            isFirstOrder: false,
            shippingMethod: d.shippingMethod,
            shippingName,
            shippingPhone: normalizedPhone,
            zaloPhone: normalizedZalo,
            countryCode: resolvedCountry,
            contactChannel: resolvedChannel,
            orderLocale: resolvedLocale,
            shippingAddress,
            note: d.note,
            subtotal,
            discountAmount,
            shippingFee,
            depositAmount,
            codAmount,
            totalAmount,
            shippingConfirmedByAdmin: true,
            adminConfirmedAt: new Date(),
            adminConfirmedById: admin.id,
            timelineJson: JSON.stringify(initialTimeline),
            items: { create: orderItemsData },
          },
          include: { items: true },
        });

        return { order, lowStockTriggered };
      },
      { timeout: 15000 }
    );

    const createdOrder = txResult.order;
    const { ipAddress, userAgent } = getClientMeta(request);

    await Promise.all([
      recordAuditLog({
        actorUserId: admin.id,
        targetUserId: linkedCustomer?.id || null,
        action: "ADMIN_CREATED_ORDER",
        ipAddress,
        userAgent,
        metadata: {
          orderId: createdOrder.id,
          orderCode: createdOrder.orderCode,
          assignedPhone: normalizedPhone,
          linkedToExistingUser: Boolean(linkedCustomer),
          totalAmount,
          itemCount: orderItemsData.length,
        },
      }),
      linkedCustomer
        ? prisma.notification.create({
            data: {
              userId: linkedCustomer.id,
              title: `Admin đã tạo đơn hàng ${createdOrder.orderCode}`,
              message: `Đơn hàng sỉ trị giá ${totalAmount.toLocaleString("vi-VN")} ₫ đã được tạo bởi ${admin.fullName}.`,
              type: "ORDER",
              linkUrl: `/orders/${createdOrder.id}`,
            },
          })
        : Promise.resolve(null),
    ]);

    const totalItemQty = orderItemsData.reduce((s, i) => s + i.quantity, 0);
    after(async () => {
      await Promise.all([
        notifyNewOrderTelegram({
          orderCode: createdOrder.orderCode,
          customerName: shippingName,
          shopName: linkedCustomer
            ? `${linkedCustomer.shopName} (Admin tạo hộ)`
            : `${shippingName} (SĐT chưa có TK)`,
          phone: normalizedPhone,
          itemCount: totalItemQty,
          totalAmount,
          ownerAdminId: orderOwnerAdminId,
          ownerAdminTag: ownerAdminTag || undefined,
        }),
        notifyLowStockTelegram(txResult.lowStockTriggered),
      ]);
    });

    return NextResponse.json(
      {
        order: sanitizeOrderForRole(createdOrder, admin.role),
        linkedToExistingUser: Boolean(linkedCustomer),
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof OutOfStockError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("POST /api/admin/orders error:", err);
    return NextResponse.json(
      { error: "Không thể tạo đơn hàng hộ khách" },
      { status: 500 }
    );
  }
}
