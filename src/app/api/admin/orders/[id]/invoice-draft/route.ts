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
import { deleteInvoicePdf, saveInvoicePdf } from "@/lib/invoice-storage";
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

    const rl = checkRateLimit(`invoice-draft:${admin.id}`, 30, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Thao tác tải bản nháp quá nhanh, vui lòng thử lại sau ít phút" },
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
        timelineJson: true,
        invoiceStatus: true,
        invoiceDraftStorageKey: true,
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
            ? `Đơn hàng này thuộc nhánh [${order.ownerAdminTag}], bạn không có quyền gửi bản nháp hóa đơn.`
            : "Đơn hàng này không thuộc nhánh của bạn.",
        },
        { status: 403 }
      );
    }
    if (order.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Không thể gửi bản nháp hóa đơn cho đơn hàng đã hủy" },
        { status: 400 }
      );
    }
    if (order.invoiceStatus === "ISSUED") {
      return NextResponse.json(
        { error: "Đơn hàng đã phát hành hóa đơn chính thức" },
        { status: 400 }
      );
    }
    if (
      order.invoiceStatus !== "REQUESTED" &&
      order.invoiceStatus !== "DRAFT_SENT" &&
      order.invoiceStatus !== "CUSTOMER_REJECTED"
    ) {
      return NextResponse.json(
        {
          error:
            order.invoiceStatus === "CUSTOMER_CONFIRMED"
              ? "Khách hàng đã xác nhận bản nháp. Vui lòng chuyển sang Bước 2 để phát hành hóa đơn chính thức."
              : "Đơn hàng chưa có yêu cầu xuất hóa đơn từ khách hàng.",
        },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const draftNote = String(formData.get("draftNote") || "").trim().slice(0, 500);

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file bản nháp Hóa đơn điện tử (PDF)" },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_INVOICE_PDF_BYTES) {
      return NextResponse.json(
        { error: "File bản nháp PDF phải có dung lượng tối đa 10 MB" },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (!isPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "File tải lên không phải định dạng PDF hợp lệ (%PDF-)" },
        { status: 400 }
      );
    }

    const previousDraftKey = order.invoiceDraftStorageKey;
    const storageKey = `draft-${order.orderCode}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.pdf`;
    await saveInvoicePdf(storageKey, buffer);

    const safeFileName = sanitizeFileName(
      file.name || `BanNhap-HoaDon-${order.orderCode}.pdf`
    );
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
          (fresh.invoiceStatus !== "REQUESTED" &&
            fresh.invoiceStatus !== "DRAFT_SENT" &&
            fresh.invoiceStatus !== "CUSTOMER_REJECTED")
        ) {
          throw new Error("INVOICE_DRAFT_STATE_CHANGED");
        }
        const timeline = parseTimeline(fresh.timelineJson);
        const event: TimelineEvent = {
          status: fresh.status,
          label: "Admin đã gửi Bản nháp Hóa đơn điện tử chờ xác nhận",
          at: now.toISOString(),
          actor: admin.fullName,
          note: draftNote || safeFileName,
        };
        return tx.order.update({
          where: { id: order.id },
          data: {
            invoiceStatus: "DRAFT_SENT",
            invoiceDraftFileName: safeFileName,
            invoiceDraftStorageKey: storageKey,
            invoiceDraftNote: draftNote,
            invoiceDraftSentAt: now,
            invoiceRejectReason: "",
            invoiceRejectedAt: null,
            timelineJson: JSON.stringify([...timeline, event]),
          },
          include: { items: true },
        });
      });
    } catch (txErr) {
      await deleteInvoicePdf(storageKey).catch(() => {});
      if (
        txErr instanceof Error &&
        txErr.message === "INVOICE_DRAFT_STATE_CHANGED"
      ) {
        return NextResponse.json(
          { error: "Trạng thái hóa đơn hoặc đơn hàng vừa thay đổi, vui lòng tải lại trang." },
          { status: 409 }
        );
      }
      throw txErr;
    }

    if (previousDraftKey && previousDraftKey !== storageKey) {
      await deleteInvoicePdf(previousDraftKey).catch(() => {});
    }

    if (order.userId) {
      await prisma.notification.create({
        data: {
          userId: order.userId,
          title: `Kiểm tra Bản nháp HĐĐT đơn ${order.orderCode}`,
          message:
            draftNote ||
            `Admin đã gửi bản nháp Hóa đơn điện tử cho đơn ${order.orderCode}. Vui lòng kiểm tra và xác nhận để tiến hành xuất hóa đơn chính thức.`,
          type: "INVOICE",
          linkUrl: `/orders/${order.id}`,
        },
      });
    }

    await recordAuditLog({
      actorUserId: admin.id,
      targetUserId: order.userId,
      action: "INVOICE_DRAFT_SENT",
      ipAddress,
      userAgent,
      metadata: {
        orderId: order.id,
        orderCode: order.orderCode,
        fileName: safeFileName,
        fileSize: file.size,
      },
    });

    return NextResponse.json({
      ok: true,
      order: sanitizeOrderForRole(updated, admin.role),
      message: "Đã gửi Bản nháp Hóa đơn điện tử tới khách hàng để xác nhận!",
    });
  } catch (err) {
    console.error("POST /api/admin/orders/[id]/invoice-draft error:", err);
    return NextResponse.json(
      { error: "Không thể gửi bản nháp hóa đơn lúc này" },
      { status: 500 }
    );
  }
}
