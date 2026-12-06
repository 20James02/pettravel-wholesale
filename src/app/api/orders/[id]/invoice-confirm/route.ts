import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getClientMeta, sanitizeOrderForRole } from "@/lib/security";
import { parseTimeline, type TimelineEvent } from "@/lib/order-workflow";
import { recordAuditLog } from "@/lib/audit";

const confirmSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CONFIRM"),
  }),
  z.object({
    action: z.literal("REJECT"),
    reason: z
      .string()
      .trim()
      .min(3, "Vui lòng nhập lý do từ chối hoặc thông tin cần chỉnh sửa (tối thiểu 3 ký tự)")
      .max(500),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ipAddress, userAgent } = getClientMeta(request);

  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const { id } = await context.params;
    const body = await request.json();
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Yêu cầu xác nhận hóa đơn không hợp lệ",
        },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderCode: true,
        userId: true,
        status: true,
        invoiceStatus: true,
        timelineJson: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng" },
        { status: 404 }
      );
    }

    if (order.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Không thể xác nhận hóa đơn cho đơn hàng đã hủy" },
        { status: 400 }
      );
    }

    if (order.userId !== user.id) {
      return NextResponse.json(
        { error: "Chỉ chủ đơn hàng mới có quyền xác nhận hoặc yêu cầu sửa bản nháp hóa đơn" },
        { status: 403 }
      );
    }

    if (order.invoiceStatus !== "DRAFT_SENT") {
      return NextResponse.json(
        { error: "Đơn hàng hiện không có bản nháp hóa đơn đang chờ xác nhận" },
        { status: 400 }
      );
    }

    const now = new Date();
    const timeline = parseTimeline(order.timelineJson);

    const staffRecipients = await prisma.user.findMany({
      where: {
        role: { in: ["ADMIN", "ACCOUNTANT"] },
        isActive: true,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (parsed.data.action === "CONFIRM") {
      const event: TimelineEvent = {
        status: order.status,
        label: "Đại lý xác nhận Bản nháp HĐĐT chính xác",
        at: now.toISOString(),
        actor: user.shopName || user.fullName,
        note: "Sẵn sàng để Admin phát hành Hóa đơn điện tử chính thức",
      };

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          invoiceStatus: "CUSTOMER_CONFIRMED",
          invoiceConfirmedAt: now,
          invoiceRejectReason: "",
          invoiceRejectedAt: null,
          timelineJson: JSON.stringify([...timeline, event]),
        },
        include: { items: true },
      });

      if (staffRecipients.length > 0) {
        await prisma.notification.createMany({
          data: staffRecipients.map((s) => ({
            userId: s.id,
            title: `Đại lý đã XÁC NHẬN bản nháp HĐĐT ${order.orderCode}`,
            message: `${user.shopName || user.fullName} đã xác nhận bản nháp hóa đơn chính xác. Vui lòng tiến hành xuất hóa đơn chính thức và tải PDF lên đơn hàng.`,
            type: "INVOICE",
            linkUrl: "/admin/invoices",
          })),
        });
      }

      await recordAuditLog({
        actorUserId: user.id,
        targetUserId: order.userId,
        action: "INVOICE_CUSTOMER_CONFIRMED",
        ipAddress,
        userAgent,
        metadata: { orderId: order.id, orderCode: order.orderCode },
      });

      return NextResponse.json({
        ok: true,
        order: sanitizeOrderForRole(updated, user.role),
        message:
          "Đã xác nhận bản nháp chính xác! Admin đã nhận thông báo và sẽ tiến hành phát hành hóa đơn chính thức.",
      });
    }

    // REJECT
    const reason = parsed.data.reason;
    const event: TimelineEvent = {
      status: order.status,
      label: "Đại lý từ chối Bản nháp HĐĐT (yêu cầu chỉnh sửa)",
      at: now.toISOString(),
      actor: user.shopName || user.fullName,
      note: `Lý do: ${reason}`,
    };

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        invoiceStatus: "CUSTOMER_REJECTED",
        invoiceRejectReason: reason,
        invoiceRejectedAt: now,
        timelineJson: JSON.stringify([...timeline, event]),
      },
      include: { items: true },
    });

    if (staffRecipients.length > 0) {
      await prisma.notification.createMany({
        data: staffRecipients.map((s) => ({
          userId: s.id,
          title: `Đại lý TỪ CHỐI bản nháp HĐĐT ${order.orderCode}`,
          message: `${user.shopName || user.fullName} báo cần chỉnh sửa: "${reason}"`,
          type: "INVOICE",
          linkUrl: "/admin/invoices",
        })),
      });
    }

    await recordAuditLog({
      actorUserId: user.id,
      targetUserId: order.userId,
      action: "INVOICE_CUSTOMER_REJECTED",
      ipAddress,
      userAgent,
      metadata: { orderId: order.id, orderCode: order.orderCode, reason },
    });

    return NextResponse.json({
      ok: true,
      order: sanitizeOrderForRole(updated, user.role),
      message:
        "Đã gửi ghi chú từ chối tới Admin. Admin sẽ kiểm tra, chỉnh sửa và gửi lại bản nháp mới cho bạn.",
    });
  } catch (err) {
    console.error("POST /api/orders/[id]/invoice-confirm error:", err);
    return NextResponse.json(
      { error: "Không thể gửi phản hồi bản nháp hóa đơn" },
      { status: 500 }
    );
  }
}
