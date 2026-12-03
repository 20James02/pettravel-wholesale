"use client";

import { useEffect, useState } from "react";
import {
  KeyRound,
  ShieldCheck,
  Monitor,
  Trash2,
  LogOut,
  CheckCircle2,
  Circle,
  Loader2,
} from "lucide-react";

interface ActiveSession {
  id: string;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export function AccountSecurityTab() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState("");
  const [pwError, setPwError] = useState("");

  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [sessionMsg, setSessionMsg] = useState("");

  const fetchSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await fetch("/api/account/sessions");
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const checks = {
    minLength: newPassword.length >= 8,
    hasUpper: /[A-Z]/.test(newPassword),
    hasLower: /[a-z]/.test(newPassword),
    hasNumber: /\d/.test(newPassword),
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    setPwMsg("");
    setSavingPw(true);
    try {
      const res = await fetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.error || "Không thể đổi mật khẩu");
        return;
      }
      setPwMsg(data.message || "Đổi mật khẩu thành công!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      fetchSessions();
    } catch {
      setPwError("Lỗi kết nối máy chủ");
    } finally {
      setSavingPw(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    setRevokingId(id);
    setSessionMsg("");
    try {
      const res = await fetch(`/api/account/sessions/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== id));
        setSessionMsg("Đã đăng xuất thiết bị đã chọn.");
      }
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeAllOthers = async () => {
    setRevokingId("ALL");
    setSessionMsg("");
    try {
      const res = await fetch("/api/account/sessions", { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        setSessions((prev) => prev.filter((s) => s.isCurrent));
        setSessionMsg(
          `Đã đăng xuất ${data.revokedCount ?? 0} thiết bị khác.`
        );
      }
    } finally {
      setRevokingId(null);
    }
  };

  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <div className="space-y-5">
      {/* Change Password Card */}
      <form
        onSubmit={handleChangePassword}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <KeyRound className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Đổi mật khẩu tài khoản
            </h2>
            <p className="text-xs text-slate-500">
              Khi đổi mật khẩu, tất cả các thiết bị khác sẽ tự động được đăng
              xuất để đảm bảo an toàn.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mật khẩu hiện tại *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Nhập mật khẩu hiện tại"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mật khẩu mới *
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự, hoa/thường/số"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Xác nhận mật khẩu mới *
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
          {[
            { ok: checks.minLength, label: "≥ 8 ký tự" },
            { ok: checks.hasUpper, label: "Chữ in hoa" },
            { ok: checks.hasLower, label: "Chữ thường" },
            { ok: checks.hasNumber, label: "Chữ số" },
          ].map((c) => (
            <div
              key={c.label}
              className={`flex items-center gap-1 ${
                c.ok ? "text-emerald-700 font-medium" : "text-slate-400"
              }`}
            >
              {c.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Circle className="h-3.5 w-3.5" />
              )}
              <span>{c.label}</span>
            </div>
          ))}
        </div>

        {pwError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {pwError}
          </div>
        )}
        {pwMsg && (
          <div className="mt-4 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            {pwMsg}
          </div>
        )}

        <div className="mt-4 flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={savingPw}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {savingPw ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
          </button>
        </div>
      </form>

      {/* Active Sessions Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Monitor className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Thiết bị đang đăng nhập ({sessions.length})
              </h2>
              <p className="text-xs text-slate-500">
                Kiểm soát và đăng xuất từ xa các phiên không nhận ra.
              </p>
            </div>
          </div>

          {otherSessionsCount > 0 && (
            <button
              type="button"
              onClick={handleRevokeAllOthers}
              disabled={revokingId === "ALL"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất {otherSessionsCount} thiết bị khác
            </button>
          )}
        </div>

        {sessionMsg && (
          <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
            {sessionMsg}
          </div>
        )}

        {loadingSessions ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải danh sách thiết bị...
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Không có phiên hoạt động nào.
          </div>
        ) : (
          <div className="space-y-2.5">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <span>{s.deviceLabel || "Trình duyệt"}</span>
                    {s.isCurrent && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Thiết bị hiện tại
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    IP: {s.ipAddress || "—"} · Hoạt động gần nhất:{" "}
                    {new Date(s.lastActiveAt).toLocaleString("vi-VN")}
                  </div>
                </div>

                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s.id)}
                    disabled={revokingId === s.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Đăng xuất
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
