import { requireAdminPagePermission } from "@/lib/auth";
import { ensureAdminProfile } from "@/lib/admin-scope";
import { getFreshWholesaleSettings } from "@/lib/settings";
import { maskSecretToken } from "@/lib/settings-types";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";
import { AdminBranchProfileCard } from "@/components/admin/AdminBranchProfileCard";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const user = await requireAdminPagePermission("settings:manage");
  const [settings, profile] = await Promise.all([
    getFreshWholesaleSettings(),
    user.role === "ADMIN" && !user.isSuperAdmin
      ? ensureAdminProfile({
          id: user.id,
          fullName: user.fullName,
          phone: user.phone,
        })
      : Promise.resolve(null),
  ]);

  const botIdPrefix = settings.telegramBotToken.includes(":")
    ? settings.telegramBotToken.split(":")[0]
    : "";

  return (
    <div className="space-y-6">
      {profile && (
        <AdminBranchProfileCard
          isSuperAdmin={user.isSuperAdmin}
          initialProfile={{
            ...profile,
            telegramBotToken: "",
            telegramBotTokenMasked: maskSecretToken(profile.telegramBotToken),
            hasTelegramBotToken: Boolean(profile.telegramBotToken.trim()),
          }}
        />
      )}

      {user.isSuperAdmin ? (
        <div className="space-y-2">
          <div className="px-1">
            <h2 className="text-base font-bold text-slate-900">
              Cấu hình mặc định Toàn Hệ Thống (Kho Tổng)
            </h2>
            <p className="text-xs text-slate-500">
              Áp dụng cho khách truy cập trực tiếp (không qua link nhánh) và làm giá trị dự phòng cho các nhánh Admin.
            </p>
          </div>
          <AdminSettingsClient
            initialSettings={{
              ...settings,
              telegramBotToken: "",
            }}
            initialTelegramMasked={maskSecretToken(settings.telegramBotToken)}
            initialHasTelegramToken={Boolean(settings.telegramBotToken.trim())}
            initialTelegramBotId={botIdPrefix}
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          Các cấu hình chung của Kho Tổng (tỷ giá USD, đơn tối thiểu, miễn phí vận chuyển, SEO &amp; Pixel chung) do <strong>Super Admin</strong> quản lý. Mọi thông tin liên hệ, link mời, tag đơn hàng, tài khoản ngân hàng và Telegram riêng của bạn được cấu hình đầy đủ ở biểu mẫu phía trên.
        </div>
      )}
    </div>
  );
}
