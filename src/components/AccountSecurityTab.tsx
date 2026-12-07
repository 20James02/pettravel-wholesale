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
import { useI18n } from "@/components/I18nProvider";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";
import { formatDateTimeVN } from "@/lib/text";

interface ActiveSession {
  id: string;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export function AccountSecurityTab() {
  const { locale } = useI18n();
  const ext = getExtendedStrings(locale);
  const sec = ext.security;
  const fpw = ext.forcePw;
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
        setPwError(
          locale === "vi" && data.error
            ? data.error
            : fpw.errCriteria
        );
        return;
      }
      setPwMsg(
        locale === "vi" && data.message ? data.message : fpw.successMsg
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      fetchSessions();
    } catch {
      setPwError(locale === "vi" ? "Lỗi kết nối máy chủ" : "Server connection error");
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
        setSessionMsg(sec.revokedOneMsg);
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
          `${sec.revokeOthersPrefix} (${data.revokedCount ?? 0}).`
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
              {sec.changePwTitle}
            </h2>
            <p className="text-xs text-slate-500">
              {sec.changePwDesc}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {sec.currentPwLabel} *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {sec.newPwLabel} *
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {sec.confirmPwLabel} *
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
          {[
            { ok: checks.minLength, label: fpw.ruleLen },
            { ok: checks.hasUpper, label: fpw.ruleUpper },
            { ok: checks.hasLower, label: fpw.ruleLower },
            { ok: checks.hasNumber, label: fpw.ruleNum },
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
            {savingPw ? sec.updatingBtn : sec.updatePwBtn}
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
                {sec.sessionsTitle} ({sessions.length})
              </h2>
              <p className="text-xs text-slate-500">
                {sec.sessionsDesc}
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
              {sec.revokeOthersPrefix} ({otherSessionsCount})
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
            {sec.loadingSessions}
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            {sec.noSessions}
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
                    <span>{s.deviceLabel || "Browser"}</span>
                    {s.isCurrent && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {sec.currentDevice}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    IP: {s.ipAddress || "—"} · {sec.lastActive}:{" "}
                    {formatDateTimeVN(s.lastActiveAt)}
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
                    {sec.revokeBtn}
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
