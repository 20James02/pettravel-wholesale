import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { readShippingLabel } from "@/lib/shipping-label-storage";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { partner } = auth;

  const { id } = await context.params;
  const order = await prisma.order.findFirst({
    where: {
      id,
      dropshipPartnerId: partner.id,
      source: "DROPSHIP_API",
    },
    select: {
      orderCode: true,
      shippingLabelStorageKey: true,
      shippingLabelFileName: true,
      shippingLabelMimeType: true,
      shippingLabelUrl: true,
    },
  });

  if (!order) {
    return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
  }

  if (order.shippingLabelStorageKey) {
    const buf = await readShippingLabel(order.shippingLabelStorageKey);
    if (!buf) {
      return NextResponse.json(
        { error: "File phiếu vận đơn không còn tồn tại" },
        { status: 404 }
      );
    }
    const fileName =
      order.shippingLabelFileName || `label-${order.orderCode}.pdf`;
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": order.shippingLabelMimeType || "application/pdf",
        "Content-Disposition": `inline; filename="${fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (order.shippingLabelUrl) {
    return NextResponse.redirect(order.shippingLabelUrl, 302);
  }

  return NextResponse.json(
    { error: "Đơn này chưa có file phiếu vận đơn" },
    { status: 404 }
  );
}
