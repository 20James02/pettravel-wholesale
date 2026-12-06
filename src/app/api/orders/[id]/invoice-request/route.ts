import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  getClientMeta,
  hasCompleteInvoiceProfile,
  isValidTaxCode,
  sanitizeOrderForRole,
} from "@/lib/security";
import { parseTimeline, type TimelineEvent } from "@/lib/order-workflow";
import { recordAuditLog } from "@/lib/audit";

const invoiceRequestSchema = z.object({
  businessType: z.enum(["HOUSEHOLD", "COMPANY", "INDIVIDUAL"]).optional(),
  businessName: z.string().trim().max(200).optional(),
  taxCode: z.string().trim().max(20).optional(),
  taxAddress: z.string().trim().max(300).optional(),
  invoiceEmail: z.string().trim().max(120).optional(),
});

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
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            businessType: true,
            businessName: true,
            taxCode: true,
            taxAddress: true,
            invoiceEmail: true,
            email: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng" },
        { status: 404 }
      );
    }

    if (!hasPermission(user.role, "invoices:manage") && order.userId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (order.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Không thể yêu cầu xuất hóa đơn cho đơn hàng đã hủy" },
        { status: 400 }
      );
    }

    if (order.invoiceStatus === "ISSUED") {
      return NextResponse.json(
        { error: "Đơn hàng này đã được phát hành hóa đơn điện tử" },
        { status: 400 }
      );
    }

    if (
      order.invoiceStatus === "DRAFT_SENT" ||
      order.invoiceStatus === "CUSTOMER_CONFIRMED"
    ) {
      return NextResponse.json(
        {
          error:
            order.invoiceStatus === "CUSTOMER_CONFIRMED"
              ? "Bản nháp hóa đơn đã được xác nhận và đang chờ phát hành chính thức"
              : "Admin đã gửi bản nháp hóa đơn. Vui lòng kiểm tra và xác nhận hoặc yêu cầu chỉnh sửa trên bản nháp.",
        },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = invoiceRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin xuất hóa đơn không hợp lệ" },
        { status: 400 }
      );
    }

    const merged = {
      businessType:
        parsed.data.businessType || order.user?.businessType || "HOUSEHOLD",
      businessName:
        (parsed.data.businessName !== undefined
          ? parsed.data.businessName
          : order.user?.businessName
        )?.trim() || "",
      taxCode:
        (parsed.data.taxCode !== undefined
          ? parsed.data.taxCode
          : order.user?.taxCode
        )?.trim() || "",
      taxAddress:
        (parsed.data.taxAddress !== undefined
          ? parsed.data.taxAddress
          : order.user?.taxAddress
        )?.trim() || "",
      invoiceEmail:
        (parsed.data.invoiceEmail !== undefined
          ? parsed.data.invoiceEmail
          : order.user?.invoiceEmail || order.user?.email || ""
        )?.trim() || "",
    };

    if (merged.taxCode && !isValidTaxCode(merged.taxCode)) {
      return NextResponse.json(
        { error: "Mã số thuế phải gồm 10 chữ số (hoặc 10 số-3 số chi nhánh)" },
        { status: 400 }
      );
    }

    if (!hasCompleteInvoiceProfile(merged)) {
      return NextResponse.json(
        {
          error:
            "Vui lòng điền đầy đủ Tên Hộ kinh doanh/Công ty, Mã số thuế, Địa chỉ xuất hóa đơn và Email nhận hóa đơn",
          needsInvoiceInfo: true,
        },
        { status: 422 }
      );
    }

    const now = new Date();
    const timeline = parseTimeline(order.timelineJson);
    const event: TimelineEvent = {
      status: order.status,
      label: "Khách hàng yêu cầu xuất Hóa đơn điện tử",
      at: now.toISOString(),
      actor: user.fullName,
      note: `${merged.businessName} · MST: ${merged.taxCode}`,
    };

    const [, updatedOrder, admins] = await Promise.all([
      // Save back to user profile for future orders (if order is linked to a user)
      order.userId
        ? prisma.user.update({
            where: { id: order.userId },
            data: {
              businessType: merged.businessType,
              businessName: merged.businessName,
              taxCode: merged.taxCode,
              taxAddress: merged.taxAddress,
              invoiceEmail: merged.invoiceEmail,
            },
          })
        : Promise.resolve(null),
      prisma.order.update({
        where: { id: order.id },
        data: {
          invoiceStatus: "REQUESTED",
          invoiceRequestedAt: now,
          invoiceBusinessName: merged.businessName,
          invoiceTaxCode: merged.taxCode,
          invoiceTaxAddress: merged.taxAddress,
          invoiceEmail: merged.invoiceEmail,
          timelineJson: JSON.stringify([...timeline, event]),
        },
        include: { items: true },
      }),
      prisma.user.findMany({
        where: {
          role: { in: ["ADMIN", "ACCOUNTANT"] },
          isActive: true,
          status: "ACTIVE",
        },
        select: { id: true },
      }),
    ]);

    // Notify all Admins
    if (admins.length > 0) {
      await prisma.notification.createMany({
        data: admins.map((a) => ({
          userId: a.id,
          title: `Yêu cầu xuất HĐĐT đơn ${order.orderCode}`,
          message: `${merged.businessName} (MST: ${merged.taxCode}) yêu cầu xuất hóa đơn điện tử. Vui lòng xử lý và tải PDF lên đơn hàng.`,
          type: "INVOICE",
          linkUrl: `/admin/orders/${order.id}`,
        })),
      });
    }

    await recordAuditLog({
      actorUserId: user.id,
      targetUserId: order.userId,
      action: "INVOICE_REQUESTED",
      ipAddress,
      userAgent,
      metadata: {
        orderId: order.id,
        orderCode: order.orderCode,
        taxCode: merged.taxCode,
        businessName: merged.businessName,
      },
    });

    return NextResponse.json({
      ok: true,
      order: sanitizeOrderForRole(updatedOrder, user.role),
      message:
        "Đã gửi yêu cầu xuất Hóa đơn điện tử thành công! Admin sẽ xử lý và tải bản PDF lên đơn hàng.",
    });
  } catch (err) {
    console.error("POST /api/orders/[id]/invoice-request error:", err);
    return NextResponse.json(
      { error: "Không thể gửi yêu cầu xuất hóa đơn" },
      { status: 500 }
    );
  }
}
