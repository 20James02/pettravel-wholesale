import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { sendTelegramAlert, escapeTelegramHtml } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const disputeSchema = z.object({
  note: z
    .string()
    .trim()
    .min(5, "Vui lòng nhập lý do khiếu nại tối thiểu 5 ký tự")
    .max(500),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { partner } = auth;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = disputeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Nội dung phản hồi chưa hợp lệ" },
      { status: 400 }
    );
  }

  const order = await prisma.order.findFirst({
    where: {
      id,
      dropshipPartnerId: partner.id,
      source: "DROPSHIP_API",
      returnStatus: "RETURN_INSPECTED",
    },
    select: {
      id: true,
      orderCode: true,
      externalOrderCode: true,
      ownerAdminId: true,
      returnFaultParty: true,
    },
  });

  if (!order) {
    return NextResponse.json(
      { error: "Chỉ có thể gửi phản hồi cho đơn hoàn đã được kho kiểm hàng" },
      { status: 404 }
    );
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      returnDisputeStatus: "DISPUTED",
      returnDisputeNote: parsed.data.note,
      returnDisputeAt: new Date(),
    },
  });

  after(async () => {
    const adminProfile = order.ownerAdminId
      ? await prisma.adminProfile.findUnique({
          where: { userId: order.ownerAdminId },
          select: { telegramBotToken: true, telegramChatId: true },
        })
      : null;
    const msg =
      `⚠️ <b>KHIẾU NẠI ĐƠN HOÀN DROPSHIP</b>\n` +
      `• Đối tác: <b>${escapeTelegramHtml(partner.name)}</b> (${escapeTelegramHtml(partner.code)})\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(order.orderCode)}</code>\n` +
      `• Phản hồi: ${escapeTelegramHtml(parsed.data.note)}\n` +
      `<i>Vui lòng vào Admin → Dropship & API để xem lại video và xử lý!</i>`;
    await sendTelegramAlert(
      msg,
      adminProfile?.telegramBotToken && adminProfile?.telegramChatId
        ? {
            botToken: adminProfile.telegramBotToken,
            chatId: adminProfile.telegramChatId,
          }
        : undefined
    ).catch(() => {});
  });

  return NextResponse.json({ ok: true });
}
