import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canMutateOrder } from "@/lib/admin-scope";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";

// Bulk update explicitly excludes CANCELLED (cancellations must be done individually with stock/voucher restore)
const bulkOrderSchema = z.object({
  orderIds: z.array(z.string().trim().min(1)).min(1).max(100),
  status: z.enum(["CONFIRMED", "PACKING", "SHIPPED", "COMPLETED"]),
});

const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  SHIPPED: "Đang giao hàng",
  COMPLETED: "Hoàn thành",
};

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;

    const body = await request.json();
    const parsed = bulkOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Danh sách đơn hoặc trạng thái không hợp lệ" },
        { status: 400 }
      );
    }

    const { orderIds, status } = parsed.data;
    const nowIso = new Date().toISOString();

    const updatedCodes = await prisma.$transaction(
      async (tx) => {
        const orders = await tx.order.findMany({
          where: {
            id: { in: orderIds },
            status: { notIn: ["CANCELLED", status] },
          },
          select: {
            id: true,
            orderCode: true,
            status: true,
            ownerAdminId: true,
            timelineJson: true,
          },
        });

        const applied: string[] = [];
        for (const ord of orders) {
          if (!canMutateOrder(auth.user, ord)) {
            continue;
          }
          let timeline: Array<Record<string, unknown>> = [];
          try {
            timeline = JSON.parse(ord.timelineJson || "[]");
          } catch {
            timeline = [];
          }
          timeline.push({
            status,
            label: `Cập nhật hàng loạt: ${STATUS_LABELS[status] || status}`,
            at: nowIso,
            actor: auth.user.fullName,
          });
          // Atomic guard prevents TOCTOU race if customer cancelled concurrently
          const res = await tx.order.updateMany({
            where: { id: ord.id, status: { not: "CANCELLED" } },
            data: {
              status,
              timelineJson: JSON.stringify(timeline),
            },
          });
          if (res.count === 1) {
            applied.push(ord.orderCode);
          }
        }
        return applied;
      },
      { timeout: 15000 }
    );

    if (updatedCodes.length === 0) {
      return NextResponse.json(
        {
          error:
            "Không có đơn hợp lệ để cập nhật (đơn đã hủy hoặc đã ở trạng thái này sẽ bị bỏ qua)",
        },
        { status: 400 }
      );
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_BULK_ORDER_STATUS",
      ipAddress,
      userAgent,
      metadata: {
        status,
        updatedCount: updatedCodes.length,
        orderCodes: updatedCodes.slice(0, 20),
      },
    });

    return NextResponse.json({ ok: true, updatedCount: updatedCodes.length });
  } catch (err) {
    console.error("POST /api/admin/orders/bulk error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái hàng loạt" },
      { status: 500 }
    );
  }
}
