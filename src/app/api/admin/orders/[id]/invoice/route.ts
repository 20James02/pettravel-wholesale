import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canMutateOrder } from "@/lib/admin-scope";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  MAX_INVOICE_PDF_BYTES,
  getClientMeta,
  isPdfBuffer,
  sanitizeFileName,
  sanitizeOrderForRole,
} from "@/lib/security";
import {
  deleteInvoicePdf,
  saveInvoicePdf,
} from "@/lib/invoice-storage";
import { parseTimeline, type TimelineEvent } from "@/lib/order-workflow";
import { recordAuditLog } from "@/lib/audit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { ipAddress, userAgent } = getClientMeta(request);

  try {
    const auth = await requireAdminPermission("invoices:manage");
    if (auth.response) return auth.response;
    const admin = auth.user;

    const rl = checkRateLimit(`invoice-upload:${admin.id}`, 20, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Tải hóa đơn quá nhanh, vui lòng thử lại sau ít phút" },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderCode: true,
        userId: true,
        ownerAdminId: true,
        ownerAdminTag: true,
        status: true,
        invoiceStatus: true,
        timelineJson: true,
        invoiceStorageKey: true,
      },
    });
    if (!order) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng" },
        { status: 404 }
      );
    }
    if (!canMutateOrder(admin, order)) {
      return NextResponse.json(
        {
          error: order.ownerAdminTag
            ? `Đơn hàng này thuộc nhánh [${order.ownerAdminTag}], bạn không có quyền phát hành hóa đơn.`
            : "Đơn hàng này không thuộc nhánh của bạn.",
        },
        { status: 403 }
      );
    }

    if (order.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Không thể phát hành hóa đơn điện tử cho đơn hàng đã hủy" },
        { status: 400 }
      );
    }

    if (order.invoiceStatus === "ISSUED") {
      return NextResponse.json(
        { error: "Đơn hàng đã phát hành hóa đơn chính thức và không thể ghi đè trực tiếp" },
        { status: 400 }
      );
    }

    if (order.invoiceStatus !== "CUSTOMER_CONFIRMED") {
      return NextResponse.json(
        {
          error:
            order.invoiceStatus === "CUSTOMER_REJECTED"
              ? "Khách hàng đã yêu cầu sửa bản nháp. Vui lòng gửi lại bản nháp mới và chờ khách xác nhận trước khi xuất chính thức."
              : "Cần hoàn tất Bước 1 (gửi bản nháp và khách hàng xác nhận) trước khi phát hành Hóa đơn điện tử chính thức.",
        },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const invoiceNumber = String(formData.get("invoiceNumber") || "")
      .trim()
      .slice(0, 80);

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file Hóa đơn điện tử định dạng PDF" },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_INVOICE_PDF_BYTES) {
      return NextResponse.json(
        { error: "File PDF phải có dung lượng từ 1 byte đến tối đa 10MB" },
        { status: 400 }
      );
    }

    const isPdfName = file.name.toLowerCase().endsWith(".pdf");
    const isPdfMime =
      file.type === "application/pdf" || file.type === "application/x-pdf";
    if (!isPdfName && !isPdfMime) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ tải lên file định dạng PDF (.pdf)" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!isPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "Nội dung file không phải định dạng PDF hợp lệ" },
        { status: 400 }
      );
    }

    const previousStorageKey = order.invoiceStorageKey;
    const storageKey = `${order.id}-${crypto.randomUUID()}.pdf`;
    const storageBackend = await saveInvoicePdf(storageKey, buffer);

    const displayFileName =
      sanitizeFileName(file.name) || `HoaDon-${order.orderCode}.pdf`;
    const now = new Date();

    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
        const fresh = await tx.order.findUnique({
          where: { id: order.id },
          select: { status: true, invoiceStatus: true, timelineJson: true },
        });
        if (
          !fresh ||
          fresh.status === "CANCELLED" ||
          fresh.invoiceStatus !== "CUSTOMER_CONFIRMED"
        ) {
          throw new Error("INVOICE_STATE_CHANGED");
        }
        const timeline = parseTimeline(fresh.timelineJson);
        const event: TimelineEvent = {
          status: fresh.status,
          label: "Admin đã phát hành & tải lên Hóa đơn điện tử (PDF)",
          at: now.toISOString(),
          actor: admin.fullName,
          note: invoiceNumber ? `Số hóa đơn: ${invoiceNumber}` : displayFileName,
        };
        return tx.order.update({
          where: { id: order.id },
          data: {
            invoiceStatus: "ISSUED",
            invoiceNumber,
            invoiceFileName: displayFileName,
            invoiceStorageKey: storageKey,
            invoiceIssuedAt: now,
            invoiceIssuedById: admin.id,
            timelineJson: JSON.stringify([...timeline, event]),
          },
          include: { items: true },
        });
      });
    } catch (txErr) {
      await deleteInvoicePdf(storageKey).catch(() => {});
      if (txErr instanceof Error && txErr.message === "INVOICE_STATE_CHANGED") {
        return NextResponse.json(
          { error: "Trạng thái hóa đơn hoặc đơn hàng vừa thay đổi, vui lòng tải lại trang." },
          { status: 409 }
        );
      }
      throw txErr;
    }

    // Only delete previous PDF after new PDF & DB commit have both succeeded
    if (previousStorageKey && previousStorageKey !== storageKey) {
      await deleteInvoicePdf(previousStorageKey).catch(() => {});
    }

    if (order.userId) {
      await prisma.notification.create({
        data: {
          userId: order.userId,
          title: `Hóa đơn điện tử đơn ${order.orderCode} đã sẵn sàng`,
          message: invoiceNumber
            ? `Hóa đơn số ${invoiceNumber} đã được tải lên. Bạn có thể xem và tải file PDF ngay trong chi tiết đơn hàng.`
            : `Hóa đơn điện tử (PDF) đã được gắn vào đơn hàng ${order.orderCode}.`,
          type: "INVOICE",
          linkUrl: `/orders/${order.id}`,
        },
      });
    }

    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: order.userId,
      action: "INVOICE_UPLOADED",
      ipAddress,
      userAgent,
      metadata: {
        orderId: order.id,
        orderCode: order.orderCode,
        invoiceNumber,
        fileName: displayFileName,
        sizeBytes: buffer.length,
        storageBackend,
      },
    });

    return NextResponse.json({
      ok: true,
      order: sanitizeOrderForRole(updated, admin.role),
      message: "Đã tải lên Hóa đơn điện tử PDF thành công",
    });
  } catch (err) {
    console.error("POST /api/admin/orders/[id]/invoice error:", err);
    return NextResponse.json(
      { error: "Không thể tải lên file hóa đơn PDF" },
      { status: 500 }
    );
  }
}
