import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { getEffectiveAdminOwnerId } from "@/lib/dropship";
import { readShippingLabel } from "@/lib/shipping-label-storage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const requestedIds: string[] = Array.isArray(body?.orderIds)
      ? body.orderIds.filter((id: unknown): id is string => typeof id === "string").slice(0, 80)
      : [];

    const ownerAdminId = getEffectiveAdminOwnerId(auth.user);

    const orders = await prisma.order.findMany({
      where: {
        source: "DROPSHIP_API",
        shippingLabelStorageKey: { not: "" },
        ...(ownerAdminId ? { ownerAdminId } : {}),
        ...(requestedIds.length > 0
          ? { id: { in: requestedIds } }
          : { status: { in: ["PENDING", "CONFIRMED", "PACKING"] } }),
      },
      select: {
        id: true,
        orderCode: true,
        shippingLabelStorageKey: true,
        shippingLabelMimeType: true,
      },
      orderBy: { createdAt: "asc" },
      take: 60,
    });

    if (orders.length === 0) {
      return NextResponse.json(
        {
          error:
            "Không tìm thấy đơn Dropship nào có file phiếu vận đơn lưu trên hệ thống để in gộp",
        },
        { status: 404 }
      );
    }

    const mergedPdf = await PDFDocument.create();
    let mergedOrderCount = 0;

    for (const ord of orders) {
      if (!ord.shippingLabelStorageKey) continue;
      const buf = await readShippingLabel(ord.shippingLabelStorageKey);
      if (!buf || buf.length === 0) continue;

      const mime = (ord.shippingLabelMimeType || "").toLowerCase();
      try {
        if (mime === "application/pdf" || buf.subarray(0, 5).toString("ascii") === "%PDF-") {
          const srcPdf = await PDFDocument.load(buf, { ignoreEncryption: true });
          const pages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
          for (const page of pages) {
            mergedPdf.addPage(page);
          }
          mergedOrderCount += 1;
        } else if (mime === "image/png" || (buf[0] === 0x89 && buf[1] === 0x50)) {
          const img = await mergedPdf.embedPng(buf);
          const page = mergedPdf.addPage([298, 420]); // A6 thermal shipping label
          const scale = Math.min(282 / img.width, 404 / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          page.drawImage(img, {
            x: (298 - w) / 2,
            y: (420 - h) / 2,
            width: w,
            height: h,
          });
          mergedOrderCount += 1;
        } else if (mime === "image/jpeg" || (buf[0] === 0xff && buf[1] === 0xd8)) {
          const img = await mergedPdf.embedJpg(buf);
          const page = mergedPdf.addPage([298, 420]);
          const scale = Math.min(282 / img.width, 404 / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          page.drawImage(img, {
            x: (298 - w) / 2,
            y: (420 - h) / 2,
            width: w,
            height: h,
          });
          mergedOrderCount += 1;
        }
      } catch (fileErr) {
        console.error(`Bulk label merge skip order ${ord.orderCode}:`, fileErr);
      }
    }

    if (mergedOrderCount === 0 || mergedPdf.getPageCount() === 0) {
      return NextResponse.json(
        { error: "Không thể đọc file vận đơn PDF/PNG/JPG từ các đơn đã chọn" },
        { status: 422 }
      );
    }

    const pdfBytes = await mergedPdf.save();
    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="LyePet-Dropship-Labels-${Date.now()}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Merged-Orders-Count": String(mergedOrderCount),
      },
    });
  } catch (err) {
    console.error("POST /api/admin/dropship/orders/bulk-labels error:", err);
    return NextResponse.json(
      { error: "Không thể tạo file PDF in gộp" },
      { status: 500 }
    );
  }
}
