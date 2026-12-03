import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { sanitizeFileName } from "@/lib/security";
import { readInvoicePdf } from "@/lib/invoice-storage";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderCode: true,
        userId: true,
        invoiceStatus: true,
        invoiceFileName: true,
        invoiceStorageKey: true,
        invoiceDraftFileName: true,
        invoiceDraftStorageKey: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn hàng" },
        { status: 404 }
      );
    }

    // Strict ownership check: ONLY order owner or authorized admin/accountant can access PDF
    const canManageInvoices = hasPermission(user.role, "invoices:manage");
    if (!canManageInvoices && order.userId !== user.id) {
      return NextResponse.json(
        { error: "Bạn không có quyền xem hóa đơn của đơn hàng này" },
        { status: 403 }
      );
    }

    const isDraft = request.nextUrl.searchParams.get("type") === "draft";
    const storageKey = isDraft
      ? order.invoiceDraftStorageKey
      : order.invoiceStorageKey;
    const rawFileName = isDraft
      ? order.invoiceDraftFileName || `BanNhap-HoaDon-${order.orderCode}.pdf`
      : order.invoiceFileName || `HoaDon-${order.orderCode}.pdf`;

    if (isDraft) {
      if (!storageKey) {
        return NextResponse.json(
          { error: "Đơn hàng chưa có bản nháp hóa đơn điện tử" },
          { status: 404 }
        );
      }
    } else if (order.invoiceStatus !== "ISSUED" || !storageKey) {
      return NextResponse.json(
        { error: "Đơn hàng chưa có hóa đơn điện tử chính thức" },
        { status: 404 }
      );
    }

    const fileBuffer = await readInvoicePdf(storageKey);
    if (!fileBuffer) {
      return NextResponse.json(
        { error: "Không tìm thấy file hóa đơn trên hệ thống lưu trữ" },
        { status: 404 }
      );
    }

    const isDownload = request.nextUrl.searchParams.get("download") === "1";
    const fileName = sanitizeFileName(rawFileName);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("GET /api/orders/[id]/invoice error:", err);
    return NextResponse.json(
      { error: "Không thể tải hóa đơn điện tử" },
      { status: 500 }
    );
  }
}
