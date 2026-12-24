"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Lock,
  ArrowRight,
  Store,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Phone,
  Eye,
  EyeOff,
} from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { ZaloRegisterModal } from "@/components/ZaloRegisterModal";
import { ForceChangePasswordModal } from "@/components/ForceChangePasswordModal";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict, ui, locale } = useI18n();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [showZaloModal, setShowZaloModal] = useState(false);
  const [forceChangePhone, setForceChangePhone] = useState<string | null>(null);
  const [forceChangeRole, setForceChangeRole] = useState<string>("CUSTOMER");

  useEffect(() => {
    if (searchParams.get("register") === "1") {
      setShowZaloModal(true);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập thất bại");
        return;
      }

      if (data.mustChangePassword || data.user?.mustChangePassword) {
        setForceChangeRole(data.user?.role || "CUSTOMER");
        setForceChangePhone(data.user?.phone || identifier);
        return;
      }

      const nextUrl = searchParams.get("next");
      const isSafeNext =
        Boolean(nextUrl) &&
        nextUrl!.startsWith("/") &&
        !nextUrl!.startsWith("//") &&
        !nextUrl!.startsWith("/\\") &&
        !nextUrl!.startsWith("/login");
      if (data.user?.role === "DROPSHIP") {
        router.push("/dropship");
      } else if (isSafeNext && nextUrl) {
        router.push(nextUrl);
      } else {
        const isStaff = ["ADMIN", "SALES_STAFF", "WAREHOUSE_STAFF", "ACCOUNTANT"].includes(
          data.user?.role || ""
        );
        router.push(isStaff ? "/admin" : "/");
      }
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoId: string, demoPass: string) => {
    setIdentifier(demoId);
    setPassword(demoPass);
    setError("");
  };

  const isDev = process.env.NODE_ENV !== "production";

  return (
    <div className="mx-auto max-w-md py-8 sm:py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            {dict.login.title}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {dict.login.subtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {dict.login.email}
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={locale === "vi" ? "0909 123 456" : "+65 9123 4567 / 0909 123 456"}
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {dict.login.password}
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-3.5 pr-11 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={dict.login.password}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
          >
            {loading ? ui.searchingStatus : dict.login.submit}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Register CTA -> Opens Zalo Admin Popup */}
        <div className="mt-5 rounded-xl border border-teal-100 bg-teal-50/50 p-4 text-center">
          <p className="text-xs text-slate-600">
            {ui.guestBannerSub}
          </p>
          <button
            type="button"
            onClick={() => setShowZaloModal(true)}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-teal-600 bg-white px-4 py-2.5 text-xs font-bold text-teal-700 shadow-2xs hover:bg-teal-700 hover:text-white transition-colors"
          >
            <UserPlus className="h-4 w-4" />
            {ui.register30s}
          </button>
        </div>

        {/* Quick Demo Accounts (dev only) */}
        {isDev && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {dict.login.demoAccounts}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => fillDemo("0909123456", "123456")}
                className="flex flex-col items-start rounded-xl border border-slate-200 p-2.5 text-left hover:border-teal-600 hover:bg-teal-50/40"
              >
                <span className="flex items-center gap-1 text-[11px] font-bold text-slate-900">
                  <Store className="h-3.5 w-3.5 text-teal-700" />
                  Đại lý cũ
                </span>
                <span className="mt-0.5 font-mono text-[10px] text-slate-500">
                  0909123456
                </span>
              </button>

              <button
                type="button"
                onClick={() => fillDemo("0912345678", "Temp1234")}
                className="flex flex-col items-start rounded-xl border border-amber-200 bg-amber-50/40 p-2.5 text-left hover:border-amber-500"
              >
                <span className="flex items-center gap-1 text-[11px] font-bold text-amber-900">
                  <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                  Đổi MK lần đầu
                </span>
                <span className="mt-0.5 font-mono text-[10px] text-amber-700">
                  0912345678
                </span>
              </button>

              <button
                type="button"
                onClick={() => fillDemo("0901888999", "admin123")}
                className="flex flex-col items-start rounded-xl border border-slate-200 p-2.5 text-left hover:border-teal-600 hover:bg-teal-50/40"
              >
                <span className="flex items-center gap-1 text-[11px] font-bold text-slate-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                  Admin
                </span>
                <span className="mt-0.5 font-mono text-[10px] text-slate-500">
                  0901888999
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Popup Zalo Register */}
      <ZaloRegisterModal
        open={showZaloModal}
        onClose={() => setShowZaloModal(false)}
      />

      {/* Popup Forced Password Change on First Login */}
      <ForceChangePasswordModal
        open={Boolean(forceChangePhone)}
        phone={forceChangePhone || undefined}
        onSuccess={() => {
          setForceChangePhone(null);
          const nextUrl = searchParams.get("next");
          const isSafeNext =
            Boolean(nextUrl) &&
            nextUrl!.startsWith("/") &&
            !nextUrl!.startsWith("//") &&
            !nextUrl!.startsWith("/\\") &&
            !nextUrl!.startsWith("/login");
          if (forceChangeRole === "DROPSHIP") {
            router.push("/dropship");
          } else if (isSafeNext && nextUrl) {
            router.push(nextUrl);
          } else {
            const isStaff = [
              "ADMIN",
              "SALES_STAFF",
              "WAREHOUSE_STAFF",
              "ACCOUNTANT",
            ].includes(forceChangeRole);
            router.push(isStaff ? "/admin" : "/");
          }
          router.refresh();
        }}
      />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md py-12 text-center text-sm text-slate-500">
          ...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
