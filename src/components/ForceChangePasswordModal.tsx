"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCartStore } from "@/store/cart-store";
import {
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Circle,
  ShieldAlert,
  LogOut,
  ArrowRight,
} from "lucide-react";

interface ForceChangePasswordModalProps {
  open: boolean;
  phone?: string;
  onSuccess?: () => void;
}

export function ForceChangePasswordModal({
  open,
  phone,
  onSuccess,
}: ForceChangePasswordModalProps) {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [dismissed, setDismissed] = useState(false);

  if (!open || dismissed) return null;

  const checks = {
    minLength: newPassword.length >= 8,
    hasUpper: /[A-Z]/.test(newPassword),
    hasLower: /[a-z]/.test(newPassword),
    hasNumber: /\d/.test(newPassword),
  };
  const passedCount = Object.values(checks).filter(Boolean).length;
  const isStrong = passedCount === 4;
  const isMatched =
    confirmPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!isStrong) {
      setError("Vui lòng đặt mật khẩu đáp ứng đủ 4 tiêu chí bảo mật bên dưới");
      return;
    }
    if (!isMatched) {
      setError("Mật khẩu xác nhận chưa khớp");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/first-change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể đổi mật khẩu");
        return;
      }

      setSuccessMsg(
        data.message || "Đổi mật khẩu thành công! Đang chuyển về trang chính..."
      );

      setTimeout(() => {
        setDismissed(true);
        if (onSuccess) {
          onSuccess();
        } else {
          router.refresh();
        }
      }, 700);
    } catch {
      setError("Không thể kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    useCartStore.getState().clearCart();
    router.push("/login");
    router.refresh();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-change-pw-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-600 to-teal-700 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 id="force-change-pw-title" className="text-base font-bold">
                Đổi mật khẩu mới (Lần đầu đăng nhập)
              </h2>
              <p className="text-xs text-white/90">
                {phone
                  ? `Tài khoản ${phone} cần đổi mật khẩu cá nhân trước khi sử dụng`
                  : "Vui lòng đặt mật khẩu mới để bảo vệ tài khoản của bạn"}
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Mật khẩu bạn vừa dùng là <strong>mật khẩu tạm do Admin cấp</strong>
              . Hãy đổi sang mật khẩu riêng để kích hoạt bảng giá sỉ và đặt
              hàng.
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mật khẩu mới
            </label>
            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label="Hiện/ẩn mật khẩu"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPass ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Strength Bar */}
            <div className="mt-2 flex gap-1.5">
              {[1, 2, 3, 4].map((level) => (
                <div
                  key={level}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    passedCount >= level
                      ? passedCount === 4
                        ? "bg-emerald-500"
                        : passedCount >= 2
                          ? "bg-amber-500"
                          : "bg-rose-500"
                      : "bg-slate-200"
                  }`}
                />
              ))}
            </div>

            {/* Criteria Checklist */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
              {[
                { ok: checks.minLength, label: "Ít nhất 8 ký tự" },
                { ok: checks.hasUpper, label: "Có chữ in hoa (A-Z)" },
                { ok: checks.hasLower, label: "Có chữ thường (a-z)" },
                { ok: checks.hasNumber, label: "Có chữ số (0-9)" },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`flex items-center gap-1.5 ${
                    item.ok ? "text-emerald-700 font-medium" : "text-slate-500"
                  }`}
                >
                  {item.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300" />
                  )}
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Xác nhận mật khẩu mới
            </label>
            <input
              type={showPass ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || Boolean(successMsg)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            {loading ? "Đang cập nhật..." : "Xác nhận đổi mật khẩu & Vào trang chính"}
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất tài khoản này
          </button>
        </form>
      </div>
    </div>
  );
}
