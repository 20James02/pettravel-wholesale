import crypto from "crypto";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canMutateOrder } from "@/lib/admin-scope";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";
import { invalidateCatalogCache } from "@/lib/catalog";
import { getFreshWholesaleSettings } from "@/lib/settings";
import { deleteInvoicePdf } from "@/lib/invoice-storage";
import { deleteShippingLabel } from "@/lib/shipping-label-storage";
import { escapeTelegramHtml, sendTelegramAlert } from "@/lib/telegram";
import { formatVnd } from "@/lib/text";

const OTP_KEY_PREFIX = "otp_del_order:";
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_OTP_ATTEMPTS = 5;

const requestOtpSchema = z.object({
  step: z.literal("REQUEST_OTP"),
  orderIds: z.array(z.string().trim().min(1)).min(1).max(50),
});

const confirmDeleteSchema = z.object({
  step: z.literal("CONFIRM_DELETE"),
  challengeId: z.string().trim().min(8).max(64),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Mã xác minh OTP phải gồm đúng 6 chữ số"),
  reason: z.string().trim().max(300).optional().default(""),
});

const payloadSchema = z.discriminatedUnion("step", [
  requestOtpSchema,
  confirmDeleteSchema,
]);

interface StoredDeleteOtpChallenge {
  adminId: string;
  orderIds: string[];
  orderCodes: string[];
  totalAmount: number;
  otpHash: string;
  attempts: number;
  expiresAt: number;
}

function hashDeleteOtp(challengeId: string, otp: string): string {
  return crypto
    .createHash("sha256")
    .update(`ptw_del_otp:${challengeId}:${otp}`)
    .digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the Telegram bot & chat ID for the requesting Admin:
 * - Branch Admin with private Telegram configured -> their private Telegram.
 * - Super Admin or fallback -> Global Warehouse Telegram.
 */
async function resolveAdminOtpTelegram(admin: {
  id: string;
  isSuperAdmin: boolean;
}): Promise<{ botToken: string; chatId: string; label: string } | null> {
  if (!admin.isSuperAdmin) {
    const profile = await prisma.adminProfile.findUnique({
      where: { userId: admin.id },
      select: {
        tagName: true,
        telegramBotToken: true,
        telegramChatId: true,
      },
    });
    if (
      profile?.telegramBotToken?.trim() &&
      profile?.telegramChatId?.trim()
    ) {
      return {
        botToken: profile.telegramBotToken.trim(),
        chatId: profile.telegramChatId.trim(),
        label: `Telegram riêng (${profile.tagName || "Nhánh của bạn"})`,
      };
    }
  }

  const globalSettings = await getFreshWholesaleSettings();
  if (
    globalSettings.telegramBotToken.trim() &&
    globalSettings.telegramChatId.trim()
  ) {
    return {
      botToken: globalSettings.telegramBotToken.trim(),
      chatId: globalSettings.telegramChatId.trim(),
      label: "Telegram Kho Tổng",
    };
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;
    const admin = auth.user;

    // Only ADMIN (Branch Admin or Super Admin) may permanently delete orders
    if (admin.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "Chỉ tài khoản Quản trị viên (Admin) mới có quyền xóa vĩnh viễn đơn hàng",
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = payloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Yêu cầu xóa đơn không hợp lệ",
        },
        { status: 400 }
      );
    }

    // ------------------------------------------------------------------
    // STEP 1: REQUEST_OTP — validate scope, send 6-digit OTP via Telegram
    // ------------------------------------------------------------------
    if (parsed.data.step === "REQUEST_OTP") {
      const rl = await checkRateLimitPersistent(
        `del-order-otp:${admin.id}`,
        5,
        10 * 60 * 1000
      );
      if (!rl.allowed) {
        return NextResponse.json(
          {
            error:
              "Bạn đã yêu cầu gửi mã xác minh quá nhiều lần. Vui lòng thử lại sau ít phút.",
          },
          { status: 429 }
        );
      }

      const uniqueIds = Array.from(new Set(parsed.data.orderIds));
      const orders = await prisma.order.findMany({
        where: { id: { in: uniqueIds } },
        select: {
          id: true,
          orderCode: true,
          ownerAdminId: true,
          ownerAdminTag: true,
          totalAmount: true,
          status: true,
        },
      });

      if (orders.length === 0) {
        return NextResponse.json(
          { error: "Không tìm thấy đơn hàng nào để xóa" },
          { status: 404 }
        );
      }

      const unauthorized = orders.filter((o) => !canMutateOrder(admin, o));
      if (unauthorized.length > 0) {
        return NextResponse.json(
          {
            error: `Không thể xóa ${unauthorized.length} đơn thuộc nhánh Admin khác (${unauthorized
              .slice(0, 3)
              .map((o) => o.orderCode)
              .join(", ")}).`,
          },
          { status: 403 }
        );
      }

      const tgDest = await resolveAdminOtpTelegram({
        id: admin.id,
        isSuperAdmin: admin.isSuperAdmin,
      });
      if (!tgDest) {
        return NextResponse.json(
          {
            error:
              "Chưa cấu hình Telegram nhận mã xác minh. Vui lòng thiết lập Telegram Bot Token & Chat ID trong mục Cài đặt trước khi xóa đơn.",
          },
          { status: 400 }
        );
      }

      const challengeId = crypto.randomBytes(12).toString("hex");
      const otp = String(crypto.randomInt(100000, 1000000));
      const totalAmount = orders.reduce((sum, o) => sum + o.totalAmount, 0);
      const orderCodes = orders.map((o) => o.orderCode);
      const previewCodes =
        orderCodes.length <= 8
          ? orderCodes.join(", ")
          : `${orderCodes.slice(0, 8).join(", ")} (+${orderCodes.length - 8} đơn khác)`;

      const otpMsg =
        `🔐 <b>MÃ XÁC MINH XÓA ĐƠN HÀNG — LyePet WholeSale</b>\n` +
        `• Mã OTP: <code>${otp}</code> <i>(hiệu lực 5 phút)</i>\n` +
        `• Admin yêu cầu: <b>${escapeTelegramHtml(admin.fullName)}</b> (${escapeTelegramHtml(admin.phone)})\n` +
        `• Số lượng: <b>${orders.length}</b> đơn hàng\n` +
        `• Mã đơn: <code>${escapeTelegramHtml(previewCodes)}</code>\n` +
        `• Tổng giá trị: <b>${escapeTelegramHtml(formatVnd(totalAmount))}</b>\n\n` +
        `⚠️ <i>Xóa đơn là thao tác VĨNH VIỄN, không thể khôi phục (tồn kho của đơn chưa hủy sẽ tự động được hoàn lại).</i>`;

      const tgRes = await sendTelegramAlert(otpMsg, {
        botToken: tgDest.botToken,
        chatId: tgDest.chatId,
      });
      if (!tgRes.ok) {
        return NextResponse.json(
          {
            error: `Không thể gửi mã xác minh qua Telegram: ${tgRes.error || "Lỗi kết nối"}`,
          },
          { status: 400 }
        );
      }

      const stored: StoredDeleteOtpChallenge = {
        adminId: admin.id,
        orderIds: orders.map((o) => o.id),
        orderCodes,
        totalAmount,
        otpHash: hashDeleteOtp(challengeId, otp),
        attempts: 0,
        expiresAt: Date.now() + OTP_TTL_MS,
      };

      await prisma.systemSetting.create({
        data: {
          key: `${OTP_KEY_PREFIX}${challengeId}`,
          valueJson: JSON.stringify(stored),
        },
      });

      // Best-effort cleanup of stale expired challenges older than 30 min
      const cutoff = new Date(Date.now() - 30 * 60 * 1000);
      prisma.systemSetting
        .deleteMany({
          where: {
            key: { startsWith: OTP_KEY_PREFIX },
            updatedAt: { lt: cutoff },
          },
        })
        .catch(() => {});

      return NextResponse.json({
        ok: true,
        challengeId,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        orderCount: orders.length,
        orderCodes,
        totalAmount,
        destinationLabel: tgDest.label,
      });
    }

    // ------------------------------------------------------------------
    // STEP 2: CONFIRM_DELETE — verify OTP, restore stock/vouchers, delete
    // ------------------------------------------------------------------
    const { challengeId, otp, reason } = parsed.data;
    const settingKey = `${OTP_KEY_PREFIX}${challengeId}`;
    const row = await prisma.systemSetting.findUnique({
      where: { key: settingKey },
    });

    if (!row) {
      return NextResponse.json(
        { error: "Phiên xác minh không tồn tại hoặc đã được sử dụng. Vui lòng gửi mã mới." },
        { status: 400 }
      );
    }

    let challenge: StoredDeleteOtpChallenge;
    try {
      challenge = JSON.parse(row.valueJson) as StoredDeleteOtpChallenge;
    } catch {
      await prisma.systemSetting.delete({ where: { key: settingKey } }).catch(() => {});
      return NextResponse.json(
        { error: "Dữ liệu xác minh không hợp lệ. Vui lòng gửi mã mới." },
        { status: 400 }
      );
    }

    if (challenge.adminId !== admin.id) {
      return NextResponse.json(
        { error: "Mã xác minh này không thuộc tài khoản của bạn" },
        { status: 403 }
      );
    }

    if (Date.now() > challenge.expiresAt) {
      await prisma.systemSetting.delete({ where: { key: settingKey } }).catch(() => {});
      return NextResponse.json(
        { error: "Mã xác minh đã hết hạn (quá 5 phút). Vui lòng bấm gửi mã mới." },
        { status: 400 }
      );
    }

    const candidateHash = hashDeleteOtp(challengeId, otp);
    if (!timingSafeHexEqual(candidateHash, challenge.otpHash)) {
      const nextAttempts = (challenge.attempts || 0) + 1;
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        await prisma.systemSetting.delete({ where: { key: settingKey } }).catch(() => {});
        return NextResponse.json(
          {
            error:
              "Bạn đã nhập sai mã OTP quá 5 lần. Phiên xác minh đã bị hủy — vui lòng yêu cầu mã mới.",
          },
          { status: 400 }
        );
      }
      await prisma.systemSetting.update({
        where: { key: settingKey },
        data: {
          valueJson: JSON.stringify({ ...challenge, attempts: nextAttempts }),
        },
      });
      return NextResponse.json(
        {
          error: `Mã OTP không chính xác (còn ${MAX_OTP_ATTEMPTS - nextAttempts} lần thử).`,
        },
        { status: 400 }
      );
    }

    // Atomically consume the OTP challenge before deleting orders (prevents double-submit / replay)
    const consumed = await prisma.systemSetting.deleteMany({
      where: { key: settingKey },
    });
    if (consumed.count === 0) {
      return NextResponse.json(
        { error: "Mã xác minh đã được sử dụng trước đó" },
        { status: 409 }
      );
    }

    // Perform atomic stock restoration + voucher refund + permanent order deletion
    const txResult = await prisma.$transaction(
      async (tx) => {
        const orders = await tx.order.findMany({
          where: { id: { in: challenge.orderIds } },
          include: {
            items: {
              select: { variantId: true, quantity: true },
            },
          },
        });

        const deletable = orders.filter((o) => canMutateOrder(admin, o));
        if (deletable.length === 0) {
          return {
            deletedIds: [] as string[],
            deletedCodes: [] as string[],
            deletedTotal: 0,
            restoredStockUnits: 0,
            pdfKeysToCleanup: [] as string[],
            labelKeysToCleanup: [] as string[],
          };
        }

        // Aggregate stock to restore ONLY for non-CANCELLED orders (CANCELLED orders already restored stock)
        const stockRestoreMap = new Map<string, number>();
        const voucherRefundMap = new Map<string, number>();
        const pdfKeysToCleanup: string[] = [];
        const labelKeysToCleanup: string[] = [];
        const dropshipRefunds: Array<{
          partnerId: string;
          orderCode: string;
          amount: number;
        }> = [];

        for (const ord of deletable) {
          if (ord.invoiceStorageKey) pdfKeysToCleanup.push(ord.invoiceStorageKey);
          if (ord.invoiceDraftStorageKey)
            pdfKeysToCleanup.push(ord.invoiceDraftStorageKey);
          if (ord.shippingLabelStorageKey)
            labelKeysToCleanup.push(ord.shippingLabelStorageKey);

          if (ord.status !== "CANCELLED") {
            if (ord.source === "DROPSHIP_API" && ord.dropshipPartnerId) {
              dropshipRefunds.push({
                partnerId: ord.dropshipPartnerId,
                orderCode: ord.orderCode,
                amount: ord.totalAmount,
              });
            }
            for (const it of ord.items) {
              if (it.variantId && it.quantity > 0) {
                stockRestoreMap.set(
                  it.variantId,
                  (stockRestoreMap.get(it.variantId) || 0) + it.quantity
                );
              }
            }
            if (ord.voucherCode) {
              voucherRefundMap.set(
                ord.voucherCode,
                (voucherRefundMap.get(ord.voucherCode) || 0) + 1
              );
            }
          }
        }

        // Deterministic sort by variantId to avoid PostgreSQL deadlocks
        const sortedVariantIds = Array.from(stockRestoreMap.keys()).sort();
        let restoredStockUnits = 0;
        for (const vid of sortedVariantIds) {
          const qty = stockRestoreMap.get(vid) || 0;
          if (qty <= 0) continue;
          const updatedVar = await tx.productVariant.updateMany({
            where: { id: vid },
            data: { stockQty: { increment: qty } },
          });
          if (updatedVar.count > 0) {
            restoredStockUnits += qty;
            const current = await tx.productVariant.findUnique({
              where: { id: vid },
              select: { stockQty: true },
            });
            if (current) {
              await tx.productVariant.update({
                where: { id: vid },
                data: {
                  stockStatus:
                    current.stockQty <= 0
                      ? "OUT_OF_STOCK"
                      : current.stockQty <= 10
                        ? "LOW_STOCK"
                        : "IN_STOCK",
                },
              });
            }
          }
        }

        for (const [vCode, count] of voucherRefundMap.entries()) {
          await tx.voucher.updateMany({
            where: { code: vCode, usedCount: { gte: count } },
            data: { usedCount: { decrement: count } },
          });
        }

        // Refund Dropship Partner debt for deleted non-cancelled DROPSHIP_API orders
        for (const ref of dropshipRefunds) {
          const p = await tx.dropshipPartner.update({
            where: { id: ref.partnerId },
            data: {
              debtBalance: { decrement: ref.amount },
              totalOrderedAmount: { decrement: ref.amount },
            },
            select: { debtBalance: true },
          });
          await tx.dropshipDebtLedger.create({
            data: {
              partnerId: ref.partnerId,
              type: "ORDER_CANCEL_REFUND",
              amount: -ref.amount,
              balanceAfter: p.debtBalance,
              referenceCode: ref.orderCode,
              note: `Hoàn công nợ do Admin ${admin.fullName} xóa vĩnh viễn đơn ${ref.orderCode}`,
              actorUserId: admin.id,
            },
          });
        }

        const deletableIds = deletable.map((o) => o.id);
        await tx.order.deleteMany({
          where: { id: { in: deletableIds } },
        });

        return {
          deletedIds: deletableIds,
          deletedCodes: deletable.map((o) => o.orderCode),
          deletedTotal: deletable.reduce((s, o) => s + o.totalAmount, 0),
          restoredStockUnits,
          pdfKeysToCleanup,
          labelKeysToCleanup,
        };
      },
      { timeout: 20000 }
    );

    if (txResult.deletedIds.length === 0) {
      return NextResponse.json(
        { error: "Không còn đơn hàng hợp lệ để xóa (có thể đã bị xóa trước đó)" },
        { status: 404 }
      );
    }

    invalidateCatalogCache();

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: admin.id,
      action: "ADMIN_DELETED_ORDER",
      ipAddress,
      userAgent,
      metadata: {
        deletedCount: txResult.deletedIds.length,
        deletedCodes: txResult.deletedCodes,
        deletedTotal: txResult.deletedTotal,
        restoredStockUnits: txResult.restoredStockUnits,
        reason: reason || "",
      },
    });

    // Background: delete orphaned PDF & shipping label files + send confirmation Telegram alert
    after(async () => {
      await Promise.all([
        ...txResult.pdfKeysToCleanup.map((key) =>
          deleteInvoicePdf(key).catch(() => {})
        ),
        ...txResult.labelKeysToCleanup.map((key) =>
          deleteShippingLabel(key).catch(() => {})
        ),
        (async () => {
          const tgDest = await resolveAdminOtpTelegram({
            id: admin.id,
            isSuperAdmin: admin.isSuperAdmin,
          });
          if (!tgDest) return;
          const preview =
            txResult.deletedCodes.length <= 8
              ? txResult.deletedCodes.join(", ")
              : `${txResult.deletedCodes.slice(0, 8).join(", ")} (+${txResult.deletedCodes.length - 8} đơn)`;
          const msg =
            `🗑️ <b>ĐÃ XÓA VĨNH VIỄN ${txResult.deletedIds.length} ĐƠN HÀNG</b>\n` +
            `• Admin: <b>${escapeTelegramHtml(admin.fullName)}</b>\n` +
            `• Mã đơn: <code>${escapeTelegramHtml(preview)}</code>\n` +
            `• Giá trị: <b>${escapeTelegramHtml(formatVnd(txResult.deletedTotal))}</b>\n` +
            `• Hoàn tồn kho: <b>+${txResult.restoredStockUnits}</b> SP` +
            (reason ? `\n• Lý do: ${escapeTelegramHtml(reason)}` : "");
          await sendTelegramAlert(msg, {
            botToken: tgDest.botToken,
            chatId: tgDest.chatId,
          });
        })(),
      ]);
    });

    return NextResponse.json({
      ok: true,
      deletedIds: txResult.deletedIds,
      deletedCodes: txResult.deletedCodes,
      restoredStockUnits: txResult.restoredStockUnits,
      message: `Đã xóa vĩnh viễn ${txResult.deletedIds.length} đơn hàng${
        txResult.restoredStockUnits > 0
          ? ` và hoàn +${txResult.restoredStockUnits} SP về tồn kho`
          : ""
      }.`,
    });
  } catch (err) {
    console.error("POST /api/admin/orders/delete error:", err);
    return NextResponse.json(
      { error: "Không thể xóa đơn hàng. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
