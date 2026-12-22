"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { formatVnd } from "@/lib/text";

export interface DeleteOrderTarget {
  id: string;
  orderCode: string;
  shopName?: string;
  totalAmount?: number;
}

interface DeleteOrderOtpModalProps {
  open: boolean;
  targets: DeleteOrderTarget[];
  onClose: () => void;
  onDeleted: (deletedIds: string[], message: string) => void;
}

export function DeleteOrderOtpModal({
  open,
  targets,
  onClose,
  onDeleted,
}: DeleteOrderOtpModalProps) {
  const [step, setStep] = useState<"CONFIRM_SEND" | "ENTER_OTP">("CONFIRM_SEND");
  const [challengeId, setChallengeId] = useState("");
  const [destinationLabel, setDestinationLabel] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [otp, setOtp] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      setStep("CONFIRM_SEND");
      setChallengeId("");
      setDestinationLabel("");
      setSecondsLeft(0);
      setOtp("");
      setReason("");
      setError("");
      setLoading(false);
    }
  }, [open]);

  // Countdown timer for OTP expiry
  useEffect(() => {
    if (!open || step !== "ENTER_OTP" || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [open, step, secondsLeft]);

  if (!open || targets.length === 0) return null;

  const totalValue = targets.reduce((s, t) => s + (t.totalAmount || 0), 0);

  const handleRequestOtp = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/orders/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "REQUEST_OTP",
          orderIds: targets.map((t) => t.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Không thể gửi mã xác minh qua Telegram");
        return;
      }
      setChallengeId(data.challengeId || "");
      setDestinationLabel(data.destinationLabel || "Telegram");
      setSecondsLeft(data.expiresInSeconds || 300);
      setOtp("");
      setStep("ENTER_OTP");
    } catch {
      setError("Lỗi kết nối máy chủ khi gửi mã xác minh");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.replace(/\D/g, "");
    if (cleanOtp.length !== 6) {
      setError("Vui lòng nhập đủ 6 chữ số mã OTP từ Telegram");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/orders/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "CONFIRM_DELETE",
          challengeId,
          otp: cleanOtp,
          reason: reason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Xác minh OTP thất bại");
        return;
      }
      onDeleted(
        data.deletedIds || targets.map((t) => t.id),
        data.message || `Đã xóa vĩnh viễn ${targets.length} đơn hàng.`
      );
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ khi xóa đơn hàng");
    } finally {
      setLoading(false);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={() => !loading && onClose()}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50 px-5 py-3.5">
          <div className="flex items-center gap-2 text-rose-800">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" />
            <h3 className="text-sm font-extrabold">
              Xóa vĩnh viễn {targets.length} đơn hàng
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-lg p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Target orders preview */}
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span>Danh sách đơn sẽ xóa ({targets.length}):</span>
              {totalValue > 0 && (
                <span className="tabular-nums text-rose-700">
                  {formatVnd(totalValue)}
                </span>
              )}
            </div>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {targets.map((t) => (
                <span
                  key={t.id}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800"
                >
                  {t.orderCode}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Thao tác này sẽ <strong>xóa hoàn toàn</strong> đơn hàng khỏi cơ sở
              dữ liệu và <strong>không thể khôi phục</strong>. Tồn kho &amp; lượt
              voucher của các đơn chưa hủy sẽ tự động được hoàn lại.
            </span>
          </div>

          {step === "CONFIRM_SEND" ? (
            <div className="space-y-3">
              <p className="text-slate-600">
                Để bảo vệ dữ liệu, hệ thống sẽ gửi{" "}
                <strong>mã xác minh OTP gồm 6 chữ số qua Telegram</strong> của
                bạn. Nhập mã này để xác nhận xóa.
              </p>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRequestOtp}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {loading ? "Đang gửi mã..." : "Gửi mã OTP qua Telegram"}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirmDelete} className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                <span>
                  Đã gửi mã OTP tới <strong>{destinationLabel}</strong>
                </span>
                <span
                  className={`font-mono font-extrabold ${
                    secondsLeft <= 60 ? "text-rose-600" : "text-sky-800"
                  }`}
                >
                  {secondsLeft > 0 ? `${mm}:${ss}` : "Hết hạn"}
                </span>
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between font-bold text-slate-800">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5 text-rose-600" />
                    Nhập mã OTP 6 chữ số *
                  </span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRequestOtp}
                    className="text-[11px] font-semibold text-teal-700 hover:underline disabled:opacity-40"
                  >
                    Gửi lại mã
                  </button>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={otp}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="••••••"
                  className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-2.5 text-center font-mono text-xl font-extrabold tracking-[0.45em] text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Lý do xóa (tùy chọn, lưu vào Nhật ký kiểm toán)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="VD: Đơn test hệ thống / Đơn tạo trùng..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={loading || otp.length !== 6 || secondsLeft <= 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  {loading ? "Đang xóa..." : `Xác nhận xóa (${targets.length})`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
