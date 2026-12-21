import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasUserPermission } from "@/lib/rbac";
import { canMutateOrder, resolveOrderBankInfo } from "@/lib/admin-scope";
import { parseTimeline, type TimelineEvent } from "@/lib/order-workflow";
import { sortOrderItems } from "@/lib/order-grouping";
import { sanitizeOrderForRole } from "@/lib/security";
import { notifyOrderCancelledTelegram } from "@/lib/telegram";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { localizeLineItems } from "@/lib/i18n/translator";

class OrderStateConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderStateConflictError";
  }
}

const customerActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MARK_TRANSFERRED"),
    paymentReference: z.string().max(120).optional().default(""),
  }),
  z.object({
    action: z.literal("CANCEL"),
    reason: z.string().max(200).optional().default(""),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;
    const isRaw = new URL(request.url).searchParams.get("raw") === "1";

    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            shopName: true,
            phone: true,
            email: true,
            businessType: true,
            businessName: true,
            taxCode: true,
            taxAddress: true,
            invoiceEmail: true,
          },
        },
        items: {
          include: {
            variant: {
              select: {
                id: true,
                imageUrl: true,
                color: true,
                size: true,
                productId: true,
                product: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    imageUrl: true,
                    category: {
                      select: {
                        id: true,
                        name: true,
                        slug: true,
                        sortOrder: true,
                      },
                    },
                    variants: {
                      select: { id: true },
                      orderBy: { id: "asc" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !order ||
      (order.userId !== user.id && !hasUserPermission(user, "orders:view"))
    ) {
      return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
    }

    const mappedItems = order.items.map((it) => {
      const product = it.variant?.product;
      const category = product?.category;
      const variantIdx =
        product?.variants && it.variantId
          ? product.variants.findIndex((v) => v.id === it.variantId)
          : -1;
      const { variant: _omitVariant, ...rawItem } = it;
      void _omitVariant;
      const base = {
        ...rawItem,
        imageUrl:
          it.imageUrl ||
          it.variant?.imageUrl ||
          product?.imageUrl ||
          "",
        productId: product?.id || it.variant?.productId || null,
        productCode: product?.code || "",
        productImageUrl: product?.imageUrl || it.imageUrl || "",
        categoryId: category?.id || null,
        categoryName: category?.name || "",
        categorySortOrder:
          typeof category?.sortOrder === "number" ? category.sortOrder : 999999,
        variantSortOrder: variantIdx >= 0 ? variantIdx : 999999,
        color: it.variant?.color || "",
        size: it.variant?.size || "",
      };
      if (user.role !== "ADMIN") {
        const { unitCost: _omit, ...rest } = base;
        void _omit;
        return rest;
      }
      return base;
    });

    const normalizedOrder = {
      ...order,
      items: sortOrderItems(mappedItems),
    };

    const [locale, bankInfo] = await Promise.all([
      isRaw ? Promise.resolve("vi" as const) : getServerLocale(),
      resolveOrderBankInfo(order.ownerAdminId),
    ]);
    const localizedItems =
      locale !== "vi"
        ? await localizeLineItems(normalizedOrder.items, locale)
        : normalizedOrder.items;

    return NextResponse.json({
      order: {
        ...normalizedOrder,
        items: localizedItems,
        bankInfo,
        canMutate: canMutateOrder(user, order),
      },
    });
  } catch (err) {
    console.error("GET /api/orders/[id] error:", err);
    return NextResponse.json({ error: "Lỗi tải chi tiết đơn hàng" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = customerActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (
      !order ||
      (order.userId !== user.id &&
        (!hasUserPermission(user, "orders:edit") || !canMutateOrder(user, order)))
    ) {
      return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
    }

    const timeline = parseTimeline(order.timelineJson);

    if (parsed.data.action === "MARK_TRANSFERRED") {
      if (order.status === "CANCELLED") {
        return NextResponse.json(
          { error: "Đơn hàng đã hủy không thể xác nhận chuyển khoản" },
          { status: 400 }
        );
      }
      if (order.paymentStatus === "PAID") {
        return NextResponse.json(
          { error: "Đơn hàng đã được xác nhận thanh toán trước đó" },
          { status: 400 }
        );
      }

      const nextTimeline: TimelineEvent[] = [
        ...timeline,
        {
          status: order.status,
          label: "Đại lý báo đã chuyển khoản thanh toán",
          at: new Date().toISOString(),
          actor: user.shopName || user.fullName,
          note: parsed.data.paymentReference
            ? `Mã GD / Ghi chú: ${parsed.data.paymentReference}`
            : "Đang chờ kế toán LyePet WholeSale xác nhận tiền về",
        },
      ];

      const updated = await prisma.order.update({
        where: { id },
        data: {
          paymentStatus: "AWAITING_CONFIRMATION",
          paymentReference: parsed.data.paymentReference || order.paymentReference,
          timelineJson: JSON.stringify(nextTimeline),
        },
        include: { items: true },
      });

      return NextResponse.json({
        order: sanitizeOrderForRole(updated, user.role),
      });
    }

    // CANCEL order (only when PENDING) + atomic status transition BEFORE restoring stock
    if (order.status !== "PENDING") {
      return NextResponse.json(
        { error: "Chỉ có thể tự hủy đơn khi đơn đang ở trạng thái Chờ xác nhận" },
        { status: 400 }
      );
    }

    const cancelTimeline: TimelineEvent[] = [
      ...timeline,
      {
        status: "CANCELLED",
        label: "Đại lý đã hủy đơn hàng",
        at: new Date().toISOString(),
        actor: user.shopName || user.fullName,
        note: parsed.data.reason || "Đã tự động hoàn lại tồn kho",
      },
    ];

    const updated = await prisma.$transaction(async (tx) => {
      // Atomically claim PENDING -> CANCELLED first to prevent double stock restoration
      const transition = await tx.order.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: "CANCELLED",
          timelineJson: JSON.stringify(cancelTimeline),
        },
      });
      if (transition.count !== 1) {
        throw new OrderStateConflictError(
          "Đơn hàng đã thay đổi trạng thái hoặc đã được hủy trước đó"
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

      if (order.voucherCode) {
        await tx.voucher.updateMany({
          where: { code: order.voucherCode, usedCount: { gt: 0 } },
          data: { usedCount: { decrement: 1 } },
        });
      }

      return tx.order.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
    });

    const cancelReason = parsed.data.reason || undefined;
    after(async () => {
      await notifyOrderCancelledTelegram({
        orderCode: order.orderCode,
        cancelledBy: `${user.fullName} (Đại lý)`,
        totalAmount: order.totalAmount,
        reason: cancelReason,
        ownerAdminId: order.ownerAdminId,
        ownerAdminTag: order.ownerAdminTag || undefined,
      });
    });

    return NextResponse.json({
      order: sanitizeOrderForRole(updated, user.role),
    });
  } catch (err) {
    if (err instanceof OrderStateConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("PATCH /api/orders/[id] error:", err);
    return NextResponse.json({ error: "Không thể cập nhật đơn hàng" }, { status: 500 });
  }
}
