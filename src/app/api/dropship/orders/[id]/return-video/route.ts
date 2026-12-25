import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import {
  getReturnVideoSignedUrl,
  readLocalReturnVideo,
} from "@/lib/return-video-storage";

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
      returnVideoStorageKey: true,
      returnVideoFileName: true,
      returnVideoMimeType: true,
    },
  });

  if (!order) {
    return NextResponse.json({ error: "Không tìm thấy đơn hàng" }, { status: 404 });
  }
  if (!order.returnVideoStorageKey) {
    return NextResponse.json(
      { error: "Video mở hàng chưa được tải lên hoặc đã tự động xóa sau 15 ngày" },
      { status: 404 }
    );
  }

  const signedUrl = await getReturnVideoSignedUrl(
    order.returnVideoStorageKey,
    order.returnVideoFileName || `return-${order.orderCode}.mp4`
  );
  if (signedUrl) {
    return NextResponse.redirect(signedUrl, 302);
  }

  const localBuf = await readLocalReturnVideo(order.returnVideoStorageKey);
  if (!localBuf) {
    return NextResponse.json({ error: "Không tìm thấy file video" }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(localBuf), {
    status: 200,
    headers: {
      "Content-Type": order.returnVideoMimeType || "video/mp4",
      "Content-Disposition": `inline; filename="${(order.returnVideoFileName || "return.mp4").replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
