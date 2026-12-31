import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { getAdminOrderTagSnapshot } from "@/lib/admin-scope";
import { hasPermission } from "@/lib/rbac";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { generateOrderCode, getClientMeta } from "@/lib/security";
import { getWholesaleSettings } from "@/lib/settings";
import {
  getResolvedUserTier,
  isVoucherEligibleForUser,
} from "@/lib/voucher-eligibility";
import { LOYALTY_TIER_MAP } from "@/lib/loyalty";
import { normalizeGeoCountry } from "@/lib/contact-channel";
import {
  formatVnd,
  getEffectiveUnitPrice,
  normalizeOrderQuantity,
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
import { getServerLocale } from "@/lib/i18n/server-locale";
import { localizeLineItems } from "@/lib/i18n/translator";
import { invalidateCatalogCache } from "@/lib/catalog";

class OutOfStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutOfStockError";
  }
}

const createOrderSchema = z.object({
  shippingMethod: z.enum(["DELIVERY", "BUS_CARGO"]).default("DELIVERY"),
  shippingName: z.string().min(2),
  shippingPhone: z.string().min(8),
  zaloPhone: z.string().max(30).optional().default(""),
  shippingAddress: z.string().min(5),
  paymentMethod: z.enum(["DEPOSIT_300K", "BANK_TRANSFER", "COD"]).default("DEPOSIT_300K"),
  contactChannel: z.enum(["ZALO", "WHATSAPP"]).optional(),
  countryCode: z.string().trim().max(4).optional(),
  orderLocale: z.string().trim().max(10).optional().default("vi"),
  voucherCode: z.string().max(40).optional().default(""),
  utmSource: z.string().trim().max(60).optional().default(""),
  utmCampaign: z.string().trim().max(80).optional().default(""),
  note: z.string().max(500).optional().default(""),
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

export async function GET(request: Request) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;
    if (user.role === "DROPSHIP") {
      return NextResponse.json(
        { error: "Tài khoản Dropship vui lòng lên đơn tại Cổng Dropship (/dropship)" },
        { status: 403 }
      );
    }
    const isRaw = new URL(request.url).searchParams.get("raw") === "1";

    const orders = await prisma.order.findMany({
      where: hasPermission(user.role, "orders:view") ? undefined : { userId: user.id },
      include: {
        user: {
          select: { id: true, fullName: true, shopName: true, phone: true, email: true },
        },
        items: {
          select: {
            id: true,
            orderId: true,
            variantId: true,
            sku: true,
            productName: true,
            variantName: true,
            imageUrl: true,
            packUnit: true,
            quantity: true,
            unitPrice: true,
            lineTotal: true,
            note: true,
            ...(user.role === "ADMIN" ? { unitCost: true } : {}),
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const locale = isRaw ? "vi" : await getServerLocale();
    if (locale !== "vi" && orders.length > 0) {
      const flatItems = orders.flatMap((o) => o.items);
      const localizedFlat = await localizeLineItems(flatItems, locale);
      let cursor = 0;
      const localizedOrders = orders.map((o) => {
        const nextItems = localizedFlat.slice(cursor, cursor + o.items.length);
        cursor += o.items.length;
        return { ...o, items: nextItems };
      });
      return NextResponse.json({ orders: localizedOrders });
    }

    return NextResponse.json({ orders });
  } catch (err) {
    console.error("GET /api/orders error:", err);
    return NextResponse.json({ error: "Không thể tải danh sách đơn hàng" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;
    if (user.role === "DROPSHIP") {
      return NextResponse.json(
        { error: "Tài khoản Dropship vui lòng lên đơn tại Cổng Dropship (/dropship)" },
        { status: 403 }
      );
    }

    const rl = await checkRateLimitPersistent(`create-order:${user.id}`, 10, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Bạn đang đặt đơn quá nhanh, vui lòng thử lại sau vài phút" },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin đơn hàng chưa đầy đủ hoặc không hợp lệ" },
        { status: 400 }
      );
    }

    // Deduplicate & aggregate quantities per variantId to prevent duplicate-SKU stock bypass
    const aggregatedMap = new Map<string, { variantId: string; quantity: number; notes: string[] }>();
    for (const rawItem of parsed.data.items) {
      const existing = aggregatedMap.get(rawItem.variantId);
      const cleanNote = rawItem.note.trim();
      if (existing) {
        existing.quantity += rawItem.quantity;
        if (cleanNote && !existing.notes.includes(cleanNote)) {
          existing.notes.push(cleanNote);
        }
      } else {
        aggregatedMap.set(rawItem.variantId, {
          variantId: rawItem.variantId,
          quantity: rawItem.quantity,
          notes: cleanNote ? [cleanNote] : [],
        });
      }
    }
    const aggregatedItems = Array.from(aggregatedMap.values());

    // Payment & deposit details are handled directly via Zalo; default all web orders to COD with 0 deposit.
    const isFirstOrder = false;
    const effectivePaymentMethod: PaymentMethod = "COD";

    const variantIds = aggregatedItems.map((i) => i.variantId);
    const dbVariants = await prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      include: { product: true },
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

    for (const reqItem of aggregatedItems) {
      const v = variantMap.get(reqItem.variantId);
      if (!v) {
        return NextResponse.json(
          { error: "Sản phẩm không tồn tại hoặc đã ngừng kinh doanh" },
          { status: 400 }
        );
      }

      if (v.stockQty <= 0) {
        return NextResponse.json(
          { error: `SKU ${v.sku} vừa hết hàng trong kho` },
          { status: 400 }
        );
      }

      const normalizedQty = normalizeOrderQuantity(
        reqItem.quantity,
        v.moq,
        v.packSize
      );
      // Allow remainder-lot purchase when remaining stock < moq or not a pack multiple (matching CartStore & Reorder)
      const qty =
        reqItem.quantity <= v.stockQty && normalizedQty > v.stockQty
          ? v.stockQty
          : normalizedQty;
      if (qty > v.stockQty) {
        return NextResponse.json(
          {
            error: `SKU ${v.sku} chỉ còn ${v.stockQty} ${v.packUnit} trong kho (bạn đặt ${qty})`,
          },
          { status: 400 }
        );
      }

      const tiers = parseTierPrices(v.tierPricesJson);
      const unitPrice = getEffectiveUnitPrice(v.wholesalePrice, tiers, qty);
      const lineTotal = unitPrice * qty;
      if (lineTotal > 2_000_000_000) {
        return NextResponse.json(
          { error: `Giá trị dòng hàng SKU ${v.sku} vượt giới hạn 2 tỷ VNĐ` },
          { status: 400 }
        );
      }

      orderItemsData.push({
        variantId: v.id,
        sku: v.sku,
        productName: v.product.name,
        variantName: v.variantName,
        imageUrl: v.imageUrl || v.product.imageUrl,
        packUnit: v.packUnit,
        quantity: qty,
        unitPrice,
        unitCost: v.costPrice || 0,
        lineTotal,
        note: reqItem.notes.join("; ").slice(0, 200),
      });
    }

    const subtotal = orderItemsData.reduce((sum, item) => sum + item.lineTotal, 0);
    if (subtotal > 2_000_000_000) {
      return NextResponse.json(
        { error: "Tổng giá trị đơn hàng vượt giới hạn 2 tỷ VNĐ trên 1 đơn. Vui lòng tách thành nhiều đơn." },
        { status: 400 }
      );
    }
    const settings = await getWholesaleSettings();
    const minOrderAmount = Math.max(0, settings.minOrderAmount ?? 2_000_000);

    // Enforce minimum order value (default 2,000,000 VND) for all storefront orders unless explicitly whitelisted
    if (
      !user.allowBelowMinOrder &&
      minOrderAmount > 0 &&
      subtotal < minOrderAmount
    ) {
      return NextResponse.json(
        {
          error: `Giá trị đơn hàng tối thiểu là ${formatVnd(minOrderAmount)} (hiện tại ${formatVnd(subtotal)}). Vui lòng thêm sản phẩm hoặc liên hệ Admin nếu bạn là khách quen.`,
        },
        { status: 400 }
      );
    }

    // Resolve dealer loyalty tier for automatic tier discount & voucher eligibility
    const userTierKey = await getResolvedUserTier(user.id);
    const tierMeta = LOYALTY_TIER_MAP[userTierKey];
    const tierDiscount =
      tierMeta && tierMeta.discountPercent > 0
        ? Math.round((subtotal * tierMeta.discountPercent) / 100)
        : 0;

    // Evaluate optional voucher server-side (with total & per-user usage limits)
    let voucherDiscount = 0;
    let appliedVoucherId = "";
    let appliedVoucherCode = "";
    let appliedVoucherUsageLimit: number | null = null;
    let appliedVoucherPerUserLimit = 0;
    let isFreeshipVoucher = false;
    const cleanVoucherCode = parsed.data.voucherCode.trim().toUpperCase();
    if (cleanVoucherCode) {
      const voucher = await prisma.voucher.findUnique({
        where: { code: cleanVoucherCode },
      });
      if (!voucher || !voucher.isActive || voucher.expiresAt <= new Date()) {
        return NextResponse.json(
          { error: `Mã voucher ${cleanVoucherCode} không tồn tại hoặc đã hết hạn` },
          { status: 400 }
        );
      }
      if (subtotal < voucher.minOrderValue) {
        return NextResponse.json(
          {
            error: `Mã ${voucher.code} yêu cầu đơn hàng tối thiểu ${formatVnd(voucher.minOrderValue)}`,
          },
          { status: 400 }
        );
      }
      if (!isVoucherEligibleForUser(voucher, user.id, userTierKey)) {
        return NextResponse.json(
          { error: `Mã voucher ${voucher.code} không áp dụng cho tài khoản của bạn` },
          { status: 400 }
        );
      }
      if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) {
        return NextResponse.json(
          { error: `Mã voucher ${voucher.code} đã hết lượt sử dụng` },
          { status: 400 }
        );
      }
      if (voucher.perUserLimit > 0) {
        const myUses = await prisma.order.count({
          where: {
            userId: user.id,
            voucherCode: voucher.code,
            status: { not: "CANCELLED" },
          },
        });
        if (myUses >= voucher.perUserLimit) {
          return NextResponse.json(
            {
              error: `Bạn đã dùng hết ${voucher.perUserLimit} lượt áp dụng mã ${voucher.code}`,
            },
            { status: 400 }
          );
        }
      }

      appliedVoucherId = voucher.id;
      appliedVoucherCode = voucher.code;
      appliedVoucherUsageLimit = voucher.usageLimit;
      appliedVoucherPerUserLimit = voucher.perUserLimit;
      if (voucher.discountType === "FREESHIP") {
        isFreeshipVoucher = true;
        voucherDiscount = 0;
      } else if (voucher.discountType === "PERCENT") {
        const safePct = Math.min(100, Math.max(0, voucher.discountValue));
        const pctDiscount = Math.round((subtotal * safePct) / 100);
        voucherDiscount = voucher.maxDiscount
          ? Math.min(pctDiscount, voucher.maxDiscount)
          : pctDiscount;
      } else {
        voucherDiscount = Math.min(subtotal, Math.max(0, voucher.discountValue));
      }
    }

    const discountAmount = Math.min(subtotal, voucherDiscount + tierDiscount);

    // Phí vận chuyển & thanh toán sẽ được Admin thông báo trực tiếp qua Zalo
    const shippingFee = 0;
    const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
    const depositAmount = 0;
    const codAmount = totalAmount;

    const zaloPhone = parsed.data.zaloPhone.trim() || parsed.data.shippingPhone.trim();
    const headerCountry =
      request.headers.get("x-vercel-ip-country") ||
      request.headers.get("cf-ipcountry");
    const countryCode = normalizeGeoCountry(
      headerCountry || parsed.data.countryCode || "VN"
    );
    const orderLocale = (parsed.data.orderLocale || "vi").slice(0, 10);
    const contactChannel: "ZALO" | "WHATSAPP" =
      parsed.data.contactChannel === "WHATSAPP" ||
      orderLocale !== "vi" ||
      (countryCode !== "VN" && !parsed.data.contactChannel)
        ? "WHATSAPP"
        : "ZALO";

    const now = new Date();
    const orderCode = generateOrderCode(now);

    // Snapshot owning Admin's fixed tag onto the order
    const orderOwnerAdminId = user.ownerAdminId || null;
    const { ownerAdminTag, ownerAdminColor } = await getAdminOrderTagSnapshot(
      orderOwnerAdminId
    );

    const discountNotes: string[] = [];
    if (tierDiscount > 0 && tierMeta) {
      discountNotes.push(
        `Chiết khấu tự động ${tierMeta.label} (-${tierMeta.discountPercent}% = -${formatVnd(tierDiscount)})`
      );
    }
    if (isFreeshipVoucher) {
      discountNotes.push(`Mã Miễn phí vận chuyển (${appliedVoucherCode})`);
    } else if (voucherDiscount > 0) {
      discountNotes.push(
        `Mã giảm giá ${appliedVoucherCode} (-${formatVnd(voucherDiscount)})`
      );
    }

    const initialTimeline: TimelineEvent[] = [
      {
        status: "PENDING",
        label: isFirstOrder
          ? "Đại lý gửi đơn đặt hàng sỉ lần đầu"
          : "Đại lý đã gửi đơn đặt hàng sỉ",
        at: now.toISOString(),
        actor: user.shopName || user.fullName,
        note: `${discountNotes.length > 0 ? `${discountNotes.join(" · ")}. ` : ""}Admin LyePet WholeSale sẽ liên hệ ${contactChannel === "WHATSAPP" ? "WhatsApp" : "Zalo"} ${zaloPhone} để chốt đơn & xử lý thanh toán trực tiếp`,
      },
    ];

    const txResult = await prisma.$transaction(async (tx) => {
      // Atomically claim voucher usage inside transaction with per-user row lock to prevent concurrent reuse bypass
      if (appliedVoucherId) {
        if (appliedVoucherPerUserLimit > 0) {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
          const myUsesTx = await tx.order.count({
            where: {
              userId: user.id,
              voucherCode: appliedVoucherCode,
              status: { not: "CANCELLED" },
            },
          });
          if (myUsesTx >= appliedVoucherPerUserLimit) {
            throw new OutOfStockError(
              `Bạn đã dùng hết ${appliedVoucherPerUserLimit} lượt áp dụng mã ${appliedVoucherCode}`
            );
          }
        }
        const nowTx = new Date();
        if (appliedVoucherUsageLimit !== null) {
          const claimed = await tx.voucher.updateMany({
            where: {
              id: appliedVoucherId,
              isActive: true,
              usedCount: { lt: appliedVoucherUsageLimit },
              expiresAt: { gt: nowTx },
            },
            data: { usedCount: { increment: 1 } },
          });
          if (claimed.count === 0) {
            throw new OutOfStockError(
              `Mã voucher ${appliedVoucherCode} vừa hết lượt hoặc đã hết hạn`
            );
          }
        } else {
          const claimed = await tx.voucher.updateMany({
            where: {
              id: appliedVoucherId,
              isActive: true,
              expiresAt: { gt: nowTx },
            },
            data: { usedCount: { increment: 1 } },
          });
          if (claimed.count === 0) {
            throw new OutOfStockError(
              `Mã voucher ${appliedVoucherCode} không còn hiệu lực`
            );
          }
        }
      }

      const lowStockTriggered: Array<{
        sku: string;
        productName: string;
        stockQty: number;
      }> = [];
      const lowThreshold = Math.max(1, settings.lowStockThreshold || 10);

      // Sort deterministically by variantId to prevent PostgreSQL deadlocks under concurrent orders
      const sortedOrderItems = [...orderItemsData].sort((a, b) =>
        a.variantId.localeCompare(b.variantId)
      );

      // Atomic conditional stock decrement prevents TOCTOU race conditions & negative stock
      for (const item of sortedOrderItems) {
        const decremented = await tx.productVariant.updateMany({
          where: {
            id: item.variantId,
            isActive: true,
            stockQty: { gte: item.quantity },
          },
          data: {
            stockQty: { decrement: item.quantity },
          },
        });
        if (decremented.count === 0) {
          throw new OutOfStockError(
            `SKU ${item.sku} không đủ tồn kho tại thời điểm chốt đơn (vui lòng tải lại giỏ hàng)`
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
          userId: user.id,
          ownerAdminId: orderOwnerAdminId,
          ownerAdminTag,
          ownerAdminColor,
          status: "PENDING",
          paymentMethod: effectivePaymentMethod,
          paymentStatus: "UNPAID",
          isFirstOrder,
          shippingMethod: parsed.data.shippingMethod,
          shippingName: parsed.data.shippingName,
          shippingPhone: parsed.data.shippingPhone,
          zaloPhone,
          shippingAddress: parsed.data.shippingAddress,
          note: parsed.data.note,
          subtotal,
          voucherCode: appliedVoucherCode,
          utmSource: parsed.data.utmSource.toLowerCase().slice(0, 60),
          utmCampaign: parsed.data.utmCampaign.slice(0, 80),
          discountAmount,
          shippingFee,
          depositAmount,
          codAmount,
          totalAmount,
          countryCode,
          contactChannel,
          orderLocale,
          timelineJson: JSON.stringify(initialTimeline),
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: {
            select: {
              id: true,
              orderId: true,
              variantId: true,
              sku: true,
              productName: true,
              variantName: true,
              imageUrl: true,
              packUnit: true,
              quantity: true,
              unitPrice: true,
              lineTotal: true,
              note: true,
            },
          },
        },
      });
      // Atomically clear server-synced cart so ordered items never resurrect on other devices
      await tx.userCart.deleteMany({ where: { userId: user.id } });
      // Save latest delivery info into customer's User profile for future orders
      await tx.user.update({
        where: { id: user.id },
        data: {
          shippingName: parsed.data.shippingName.trim(),
          shippingPhone: parsed.data.shippingPhone.trim(),
          zaloPhone,
          address: parsed.data.shippingAddress.trim(),
          defaultShippingMethod: parsed.data.shippingMethod,
        },
      });
      return { order, lowStockTriggered };
    }, { timeout: 15000 });

    const createdOrder = txResult.order;
    invalidateCatalogCache();

    // Create in-app customer notification synchronously; defer non-critical analytics & Telegram alerts with after()
    const reqUa = request.headers.get("user-agent") || "";
    const purchaseDeviceType = /Mobile|Android|iPhone|iPad|iPod/i.test(reqUa)
      ? "MOBILE"
      : "DESKTOP";
    await prisma.notification.create({
      data: {
        userId: user.id,
        title:
          contactChannel === "WHATSAPP" && orderLocale !== "vi"
            ? `Order received: ${createdOrder.orderCode}`
            : `Đã tiếp nhận đơn hàng ${createdOrder.orderCode}`,
        message:
          contactChannel === "WHATSAPP"
            ? orderLocale !== "vi"
              ? `Admin LyePet WholeSale will contact you directly on WhatsApp to confirm colors, stock & shipping.`
              : `Admin LyePet WholeSale sẽ liên hệ WhatsApp để xác nhận màu sắc & phí vận chuyển.`
            : `Admin LyePet WholeSale sẽ liên hệ Zalo để xác nhận màu sắc & phí vận chuyển.`,
        type: "ORDER",
        linkUrl: `/orders/${createdOrder.id}`,
      },
    });

    const orderClientMeta = getClientMeta(request);
    const totalItemQty = orderItemsData.reduce((s, i) => s + i.quantity, 0);
    after(async () => {
      await Promise.all([
        prisma.analyticsEvent
          .create({
            data: {
              visitorId: `user:${user.id}`,
              userId: user.id,
              visitorType: "CUSTOMER",
              eventType: "PURCHASE",
              path: "/checkout",
              productCode: createdOrder.orderCode,
              targetName: createdOrder.orderCode,
              utmSource: parsed.data.utmSource.toLowerCase().slice(0, 60),
              utmCampaign: parsed.data.utmCampaign.slice(0, 80),
              value: totalAmount,
              deviceType: purchaseDeviceType,
              ipAddress: orderClientMeta.ipAddress,
              countryCode: orderClientMeta.countryCode,
              city: orderClientMeta.city,
              lat: orderClientMeta.lat,
              lng: orderClientMeta.lng,
              browser: orderClientMeta.browser,
              os: orderClientMeta.os,
              metadataJson: JSON.stringify({ itemCount: totalItemQty }),
            },
          })
          .catch(() => {}),
        notifyNewOrderTelegram({
          orderCode: createdOrder.orderCode,
          customerName: user.fullName,
          shopName: user.shopName,
          phone: parsed.data.shippingPhone,
          itemCount: totalItemQty,
          totalAmount,
          voucherCode: appliedVoucherCode || undefined,
          ownerAdminId: orderOwnerAdminId,
          ownerAdminTag: ownerAdminTag || undefined,
        }),
        (async () => {
          const staffToNotify = await prisma.user
            .findMany({
              where: orderOwnerAdminId
                ? {
                    isActive: true,
                    OR: [
                      { id: orderOwnerAdminId },
                      { ownerAdminId: orderOwnerAdminId },
                    ],
                  }
                : { isActive: true, role: "ADMIN", isSuperAdmin: true },
              select: { id: true },
            })
            .catch(() => []);
          if (staffToNotify.length > 0) {
            await prisma.notification
              .createMany({
                data: staffToNotify.map((s) => ({
                  userId: s.id,
                  title: `Đơn sỉ mới ${createdOrder.orderCode}${ownerAdminTag ? ` [${ownerAdminTag}]` : ""}`,
                  message: `${user.shopName || user.fullName} · ${totalItemQty} SP · ${formatVnd(totalAmount)}`,
                  type: "ORDER",
                  linkUrl: `/admin/orders/${createdOrder.id}`,
                })),
              })
              .catch(() => {});
          }
        })(),
        notifyLowStockTelegram(txResult.lowStockTriggered),
      ]);
    });

    return NextResponse.json({ order: createdOrder }, { status: 201 });
  } catch (err) {
    if (err instanceof OutOfStockError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("POST /api/orders error:", err);
    return NextResponse.json({ error: "Không thể tạo đơn hàng" }, { status: 500 });
  }
}
