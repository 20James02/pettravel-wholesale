import { getWholesaleSettings } from "@/lib/settings";
import { formatVnd } from "@/lib/text";

export function escapeTelegramHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Sends a Telegram message using configured Bot Token & Chat ID.
 * Hardcoded to official api.telegram.org (SSRF-safe) with a strict 4s timeout.
 */
export async function sendTelegramAlert(
  htmlMessage: string,
  override?: { botToken: string; chatId: string }
): Promise<{ ok: boolean; error?: string }> {
  try {
    let botToken = override?.botToken?.trim() || "";
    let chatId = override?.chatId?.trim() || "";

    if (!botToken || !chatId) {
      const settings = await getWholesaleSettings();
      botToken = botToken || settings.telegramBotToken.trim();
      chatId = chatId || settings.telegramChatId.trim();
    }

    if (!botToken || !chatId) {
      return { ok: false, error: "Chưa cấu hình Telegram Bot Token hoặc Chat ID" };
    }

    // Strict token format validation (prevent path traversal / SSRF)
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
      return { ok: false, error: "Định dạng Bot Token không hợp lệ" };
    }
    if (!/^-?\d+$/.test(chatId)) {
      return { ok: false, error: "Định dạng Chat ID phải là số nguyên" };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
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
          error: `Telegram API ${res.status}: ${errText.slice(0, 140)}`,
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
}) {
  try {
    const settings = await getWholesaleSettings();
    if (!settings.telegramAlertOnOrder || !settings.telegramBotToken || !settings.telegramChatId) return;
    const voucherLine = params.voucherCode
      ? `\n🏷 Voucher: <code>${escapeTelegramHtml(params.voucherCode)}</code>`
      : "";
    const msg =
      `🛒 <b>ĐƠN SỈ MỚI — LyePet WholeSale</b>\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(params.orderCode)}</code>\n` +
      `• Đại lý: <b>${escapeTelegramHtml(params.shopName || params.customerName)}</b> (${escapeTelegramHtml(params.phone)})\n` +
      `• Số lượng: <b>${params.itemCount}</b> SP\n` +
      `• Tổng tiền: <b>${escapeTelegramHtml(formatVnd(params.totalAmount))}</b>` +
      voucherLine;
    await sendTelegramAlert(msg, {
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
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
}) {
  try {
    const settings = await getWholesaleSettings();
    if (!settings.telegramAlertOnCancel || !settings.telegramBotToken || !settings.telegramChatId) return;
    const reasonLine = params.reason
      ? `\n• Lý do: ${escapeTelegramHtml(params.reason)}`
      : "";
    const msg =
      `⚠️ <b>HỦY ĐƠN — LyePet WholeSale</b>\n` +
      `• Mã đơn: <code>${escapeTelegramHtml(params.orderCode)}</code>\n` +
      `• Thực hiện bởi: <b>${escapeTelegramHtml(params.cancelledBy)}</b>\n` +
      `• Giá trị: <b>${escapeTelegramHtml(formatVnd(params.totalAmount))}</b>` +
      reasonLine;
    await sendTelegramAlert(msg, {
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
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
    const settings = await getWholesaleSettings();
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
}) {
  try {
    const settings = await getWholesaleSettings();
    if (!settings.telegramBotToken || !settings.telegramChatId) return;
    const shopTypeLabels: Record<string, string> = {
      PET_SHOP: "Pet Shop bán lẻ",
      GROOMING_SPA: "Spa & Grooming",
      ONLINE_SHOP: "Bán Online / TMĐT",
      VET_CLINIC: "Phòng khám Thú y",
      NEW_SHOP: "Chuẩn bị mở Pet Shop",
    };
    const msg =
      `🔥 <b>KHÁCH SỈ MỚI ĐĂNG KÝ — LyePet WholeSale</b>\n` +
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
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
    });
  } catch {
    // Never fail caller
  }
}
