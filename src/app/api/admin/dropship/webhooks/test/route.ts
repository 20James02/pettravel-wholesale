import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  canAccessDropshipPartner,
  deliverWebhookToPartner,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => ({}));
    const partnerId = String(body.partnerId || "").trim();
    const deliveryId = String(body.deliveryId || "").trim();

    if (deliveryId) {
      const delivery = await prisma.dropshipWebhookDelivery.findUnique({
        where: { id: deliveryId },
        include: { partner: true },
      });
      if (!delivery) {
        return NextResponse.json({ error: "Không tìm thấy log webhook" }, { status: 404 });
      }
      if (!canAccessDropshipPartner(auth.user, delivery.partner)) {
        return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
      }
      let data: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(delivery.payloadJson);
        data = parsed.data || {};
      } catch {
        data = {};
      }
      const res = await deliverWebhookToPartner({
        partnerId: delivery.partnerId,
        endpointUrl: delivery.partner.webhookUrl || delivery.endpointUrl,
        webhookSecret: delivery.partner.webhookSecret,
        eventType: delivery.eventType as
          | "inventory.updated"
          | "inventory.out_of_stock"
          | "order.status_changed"
          | "webhook.test",
        data,
        existingDeliveryId: delivery.id,
      });
      return NextResponse.json(res);
    }

    if (!partnerId) {
      return NextResponse.json({ error: "Thiếu partnerId" }, { status: 400 });
    }
    const partner = await prisma.dropshipPartner.findUnique({
      where: { id: partnerId },
    });
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, partner)) {
      return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
    }
    if (!partner.webhookUrl) {
      return NextResponse.json(
        { error: "Đối tác chưa cấu hình Webhook URL" },
        { status: 400 }
      );
    }

    const res = await deliverWebhookToPartner({
      partnerId: partner.id,
      endpointUrl: partner.webhookUrl,
      webhookSecret: partner.webhookSecret,
      eventType: "webhook.test",
      data: {
        partnerCode: partner.code,
        message: "Ping kiểm tra kết nối Webhook từ LyePet WholeSale",
      },
    });
    return NextResponse.json(res);
  } catch (err) {
    console.error("POST /api/admin/dropship/webhooks/test error:", err);
    return NextResponse.json(
      { error: "Không thể gửi Webhook kiểm tra" },
      { status: 500 }
    );
  }
}
