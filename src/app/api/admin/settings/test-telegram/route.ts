import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth";
import {
  detectTelegramChats,
  escapeTelegramHtml,
  sendTelegramAlert,
} from "@/lib/telegram";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";

export async function POST(request: Request) {
  const auth = await requireAdminPermission("settings:manage");
  if (auth.response) return auth.response;

  const body = await request.json().catch(() => ({}));
  const action = typeof body?.action === "string" ? body.action : "test";
  const botToken =
    typeof body?.telegramBotToken === "string"
      ? body.telegramBotToken.trim()
      : "";
  const chatId =
    typeof body?.telegramChatId === "string" ? body.telegramChatId.trim() : "";

  if (action === "detect") {
    const detected = await detectTelegramChats(botToken || undefined);
    if (!detected.ok) {
      return NextResponse.json(
        { ok: false, error: detected.error || "Không thể kiểm tra Bot Telegram" },
        { status: 400 }
      );
    }
    return NextResponse.json({
      ok: true,
      botId: detected.botId,
      botUsername: detected.botUsername,
      botName: detected.botName,
      chats: detected.chats || [],
    });
  }

  const result = await sendTelegramAlert(
    `✅ <b>Kết nối thành công — LyePet WholeSale</b>\n` +
      `Cảnh báo đơn sỉ mới, hủy đơn &amp; tồn kho thấp đã sẵn sàng hoạt động.\n` +
      `Thực hiện bởi: <b>${escapeTelegramHtml(auth.user.fullName)}</b>`,
    botToken || chatId ? { botToken, chatId } : undefined
  );

  const { ipAddress, userAgent } = getClientMeta(request);
  await recordAuditLog({
    actorUserId: auth.user.id,
    action: "ADMIN_TESTED_TELEGRAM",
    ipAddress,
    userAgent,
    metadata: { ok: result.ok },
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error || "Không gửi được tin nhắn thử" },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}
