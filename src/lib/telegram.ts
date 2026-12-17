import { getFreshWholesaleSettings } from "@/lib/settings";
import { resolveTelegramDestination } from "@/lib/admin-scope";
import { formatVnd } from "@/lib/text";

export function escapeTelegramHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatTelegramApiError(
  status: number,
  rawBody: string,
  botUsername?: string
): string {
  let desc = rawBody;
  try {
    const parsed = JSON.parse(rawBody) as { description?: string };
    if (parsed?.description) desc = parsed.description;
  } catch {
    // keep rawBody
  }
  const lower = desc.toLowerCase();
  const botHandle = botUsername ? `@${botUsername}` : "Bot Telegram của bạn";

  if (lower.includes("bots can't send messages to bots")) {
    return `Chat ID bạn nhập đang là ID của chính con Bot (${botHandle}). Bot không thể tự nhắn cho chính nó — hãy mở ${botHandle} trên Telegram bấm Start, sau đó bấm nút "Tự lấy Chat ID" bên trên!`;
  }
  if (lower.includes("chat not found")) {
    return `Không tìm thấy cuộc trò chuyện với Chat ID này. Hãy mở ${botHandle} trên Telegram và bấm nút Start (/start) trước (hoặc thêm Bot vào nhóm rồi gửi 1 tin nhắn), sau đó bấm "Tự lấy Chat ID".`;
  }
  if (lower.includes("bot was blocked by the user")) {
    return `Tài khoản Telegram nhận tin đang chặn ${botHandle}. Vui lòng mở lại cuộc trò chuyện với Bot và bấm Unblock / Start.`;
  }
  if (status === 401 || lower.includes("unauthorized")) {
    return "Telegram Bot Token không hợp lệ hoặc đã bị thu hồi trên @BotFather.";
  }
  return `Lỗi Telegram API (${status}): ${desc.slice(0, 160)}`;
}

export interface DetectedTelegramChat {
  id: string;
  type: string;
  title: string;
  username: string;
}

/**
 * Inspects getMe + getUpdates for the configured (or typed) Bot Token
 * so the store owner can auto-fill their personal or group Chat ID in 1 click.
 */
export async function detectTelegramChats(
  overrideToken?: string
): Promise<{
  ok: boolean;
  botId?: string;
  botUsername?: string;
  botName?: string;
  chats?: DetectedTelegramChat[];
  error?: string;
}> {
  try {
    let botToken = (overrideToken || "").trim();
    if (!botToken) {
      const settings = await getFreshWholesaleSettings();
      botToken = settings.telegramBotToken.trim();
    }
    if (!botToken) {
      return {
        ok: false,
        error: "Vui lòng nhập Telegram Bot Token trước khi lấy Chat ID.",
      };
    }
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      return {
        ok: false,
        error: "Định dạng Telegram Bot Token không hợp lệ (VD: 123456789:AAH...).",
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const [meRes, updRes] = await Promise.all([
        fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
          signal: controller.signal,
          cache: "no-store",
        }),
        fetch(`https://api.telegram.org/bot${botToken}/getUpdates?limit=25`, {
          signal: controller.signal,
          cache: "no-store",
        }),
      ]);

      const meJson = (await meRes.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { id?: number; username?: string; first_name?: string };
      } | null;

      if (!meRes.ok || !meJson?.ok || !meJson.result) {
        return {
          ok: false,
          error: formatTelegramApiError(
            meRes.status,
            meJson?.description || "Unauthorized"
          ),
        };
      }

      const botId = String(meJson.result.id || botToken.split(":")[0]);
      const botUsername = meJson.result.username || "";
      const botName = meJson.result.first_name || "Telegram Bot";

      interface RawTgChat {
        id: number;
        type: string;
        title?: string;
        first_name?: string;
        last_name?: string;
        username?: string;
      }

      const updJson = (await updRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: Array<{
          message?: { chat?: RawTgChat };
          my_chat_member?: { chat?: RawTgChat };
          channel_post?: { chat?: RawTgChat };
        }>;
      } | null;

      const chatMap = new Map<string, DetectedTelegramChat>();
      const updates = Array.isArray(updJson?.result) ? updJson!.result : [];
      // Iterate newest-first so the most recent sender/group comes first
      for (let i = updates.length - 1; i >= 0; i--) {
        const u = updates[i];
        const ch =
          u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
        if (!ch || ch.id === undefined) continue;
        const idStr = String(ch.id);
        if (idStr === botId) continue; // Never pick the bot's own ID
        if (!chatMap.has(idStr)) {
          const fullName = [ch.first_name, ch.last_name]
            .filter(Boolean)
            .join(" ");
          chatMap.set(idStr, {
            id: idStr,
            type: ch.type || "private",
            title: ch.title || fullName || ch.username || idStr,
            username: ch.username || "",
          });
        }
      }

      return {
        ok: true,
        botId,
        botUsername,
        botName,
        chats: Array.from(chatMap.values()),
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Không thể kết nối tới Telegram API",
    };
  }
}

/**
 * Sends a Telegram message using configured Bot Token & Chat ID.
 * Hardcoded to official api.telegram.org (SSRF-safe) with a strict 5s timeout.
 */
export async function sendTelegramAlert(
  htmlMessage: string,
  override?: { botToken?: string; chatId?: string }
): Promise<{ ok: boolean; error?: string }> {
  try {
    let botToken = override?.botToken?.trim() || "";
    let chatId = override?.chatId?.trim() || "";

    if (!botToken || !chatId) {
      const settings = await getFreshWholesaleSettings();
      botToken = botToken || settings.telegramBotToken.trim();
      chatId = chatId || settings.telegramChatId.trim();
    }

    if (!botToken && !chatId) {
      return {
        ok: false,
        error: "Chưa cấu hình Telegram Bot Token và Chat ID.",
      };
    }
    if (!botToken) {
      return {
        ok: false,
        error:
          "Chưa có Telegram Bot Token (nếu bạn vừa nhập token, hãy dán vào ô Bot Token hoặc bấm Lưu cấu hình).",
      };
    }
    if (!chatId) {
      return {
        ok: false,
        error:
          "Chưa nhập Chat ID / Group ID nhận tin. Hãy nhắn /start cho Bot trên Telegram rồi bấm \"Tự lấy Chat ID\".",
      };
    }

    // Strict token format validation (prevent path traversal / SSRF)
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      return { ok: false, error: "Định dạng Bot Token không hợp lệ" };
    }
    if (!/^-?\d+$/.test(chatId)) {
      return { ok: false, error: "Định dạng Chat ID phải là số nguyên (VD: 123456789 hoặc -100...)" };
    }

    const botIdPrefix = botToken.split(":")[0];
    if (chatId === botIdPrefix) {
      return {
        ok: false,
        error: `Chat ID (${chatId}) đang trùng với ID của chính con Bot (phần số đứng trước dấu ":" trong Bot Token). Bot không thể tự gửi tin cho chính nó — hãy mở Bot trên Telegram bấm Start (/start), sau đó bấm nút "Tự lấy Chat ID" để điền đúng ID tài khoản/nhóm của bạn!`,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: htmlMessage,
            parse_mode: "HTML",
            disable_web_page_preview: true,
          }),
          signal: controller.signal,
        }
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          error: formatTelegramApiError(res.status, errText),
        };
      }
      return { ok: true };
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Telegram send failed",
    };
  }
}

export async function notifyNewOrderTelegram(params: {
  orderCode: string;
  customerName: string;
  shopName: string;
  phone: string;
  itemCount: number;
  totalAmount: number;
  voucherCode?: string;
  ownerAdminId?: string | null;
  ownerAdminTag?: string;
}) {
  try {
    const dest = await resolveTelegramDestination(params.ownerAdminId, "order");
    if (!dest) return;
    const tagBadge = (params.ownerAdminTag || dest.tagName)
      ? ` [${escapeTelegramHtml(params.ownerAdminTag || dest.tagName)}]`
      : "";
    const voucherLine = params.voucherCode
      ? `\n🏷 Voucher: <code>${escapeTelegramHtml(params.voucherCode)}</code>`
      : "";
    const msg =
      `🛒 <b>ĐƠN SỈ MỚI${tagBadge} — LyePet WholeSale</b>\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(params.orderCode)}</code>\n` +
      `• Đại lý: <b>${escapeTelegramHtml(params.shopName || params.customerName)}</b> (${escapeTelegramHtml(params.phone)})\n` +
      `• Số lượng: <b>${params.itemCount}</b> SP\n` +
      `• Tổng tiền: <b>${escapeTelegramHtml(formatVnd(params.totalAmount))}</b>` +
      voucherLine;
    await sendTelegramAlert(msg, {
      botToken: dest.botToken,
      chatId: dest.chatId,
    });
  } catch {
    // Never fail caller
  }
}

export async function notifyOrderCancelledTelegram(params: {
  orderCode: string;
  cancelledBy: string;
  totalAmount: number;
  reason?: string;
  ownerAdminId?: string | null;
  ownerAdminTag?: string;
}) {
  try {
    const dest = await resolveTelegramDestination(params.ownerAdminId, "cancel");
    if (!dest) return;
    const tagBadge = (params.ownerAdminTag || dest.tagName)
      ? ` [${escapeTelegramHtml(params.ownerAdminTag || dest.tagName)}]`
      : "";
    const reasonLine = params.reason
      ? `\n• Lý do: ${escapeTelegramHtml(params.reason)}`
      : "";
    const msg =
      `⚠️ <b>HỦY ĐƠN${tagBadge} — LyePet WholeSale</b>\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(params.orderCode)}</code>\n` +
      `• Thực hiện bởi: <b>${escapeTelegramHtml(params.cancelledBy)}</b>\n` +
      `• Giá trị: <b>${escapeTelegramHtml(formatVnd(params.totalAmount))}</b>` +
      reasonLine;
    await sendTelegramAlert(msg, {
      botToken: dest.botToken,
      chatId: dest.chatId,
    });
  } catch {
    // Never fail caller
  }
}

export async function notifyLowStockTelegram(
  lowItems: Array<{ sku: string; productName: string; stockQty: number }>
) {
  try {
    if (lowItems.length === 0) return;
    const settings = await getFreshWholesaleSettings();
    if (!settings.telegramAlertOnLowStock || !settings.telegramBotToken || !settings.telegramChatId) return;
    const lines = lowItems
      .slice(0, 10)
      .map(
        (i) =>
          `• <code>${escapeTelegramHtml(i.sku)}</code> (${escapeTelegramHtml(i.productName.slice(0, 40))}) → còn <b>${i.stockQty}</b>`
      )
      .join("\n");
    const msg = `📦 <b>CẢNH BÁO TỒN KHO THẤP</b>\n${lines}`;
    await sendTelegramAlert(msg, {
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
    });
  } catch {
    // Never fail caller
  }
}

export async function notifyNewLeadTelegram(params: {
  shopName: string;
  contactName?: string;
  phone: string;
  shopType: string;
  interestedCats?: string;
  note?: string;
  utmSource?: string;
  ownerAdminId?: string | null;
  ownerAdminTag?: string;
}) {
  try {
    const dest = await resolveTelegramDestination(params.ownerAdminId, "lead");
    if (!dest) return;
    const tagBadge = (params.ownerAdminTag || dest.tagName)
      ? ` [${escapeTelegramHtml(params.ownerAdminTag || dest.tagName)}]`
      : "";
    const shopTypeLabels: Record<string, string> = {
      PET_SHOP: "Pet Shop bán lẻ",
      GROOMING_SPA: "Spa & Grooming",
      ONLINE_SHOP: "Bán Online / TMĐT",
      VET_CLINIC: "Phòng khám Thú y",
      NEW_SHOP: "Chuẩn bị mở Pet Shop",
    };
    const msg =
      `🔥 <b>KHÁCH SỈ MỚI ĐĂNG KÝ${tagBadge} — LyePet WholeSale</b>\n` +
      `• Cửa hàng: <b>${escapeTelegramHtml(params.shopName)}</b>` +
      (params.contactName ? ` (${escapeTelegramHtml(params.contactName)})` : "") +
      `\n• SĐT / Zalo: <code>${escapeTelegramHtml(params.phone)}</code> (https://zalo.me/${escapeTelegramHtml(params.phone.replace(/\D/g, ""))})\n` +
      `• Mô hình: <b>${escapeTelegramHtml(shopTypeLabels[params.shopType] || params.shopType)}</b>` +
      (params.interestedCats
        ? `\n• Nhóm hàng quan tâm: ${escapeTelegramHtml(params.interestedCats)}`
        : "") +
      (params.note ? `\n• Ghi chú: ${escapeTelegramHtml(params.note)}` : "") +
      (params.utmSource ? `\n• Nguồn: ${escapeTelegramHtml(params.utmSource)}` : "");

    await sendTelegramAlert(msg, {
      botToken: dest.botToken,
      chatId: dest.chatId,
    });
  } catch {
    // Never fail caller
  }
}

export async function notifyOrderMergedTelegram(params: {
  orderCode: string;
  customerName: string;
  shopName: string;
  phone: string;
  addedUnits: number;
  addedValue: number;
  newTotalAmount: number;
  addedSummary: string;
  ownerAdminId?: string | null;
  ownerAdminTag?: string;
}) {
  try {
    const dest = await resolveTelegramDestination(params.ownerAdminId, "order");
    if (!dest) return;
    const tagBadge = (params.ownerAdminTag || dest.tagName)
      ? ` [${escapeTelegramHtml(params.ownerAdminTag || dest.tagName)}]`
      : "";
    const msg =
      `➕ <b>GỘP THÊM HÀNG VÀO ĐƠN${tagBadge} — LyePet WholeSale</b>\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(params.orderCode)}</code>\n` +
      `• Đại lý: <b>${escapeTelegramHtml(params.shopName || params.customerName)}</b> (${escapeTelegramHtml(params.phone)})\n` +
      `• Bổ sung: <b>+${params.addedUnits}</b> SP (+<b>${escapeTelegramHtml(formatVnd(params.addedValue))}</b>)\n` +
      `• Chi tiết: ${escapeTelegramHtml(params.addedSummary.slice(0, 260))}\n` +
      `• Tổng đơn mới: <b>${escapeTelegramHtml(formatVnd(params.newTotalAmount))}</b>`;
    await sendTelegramAlert(msg, {
      botToken: dest.botToken,
      chatId: dest.chatId,
    });
  } catch {
    // Never fail caller
  }
}
