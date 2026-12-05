"use client";

import { useMemo, useState } from "react";
import {
  ShieldCheck,
  Monitor,
  Users,
  Trash2,
  UserPlus,
  Copy,
  Check,
  Lock,
  Unlock,
} from "lucide-react";
import { ROLE_LABELS, type UserRole } from "@/lib/rbac";
import { formatDateTimeVN } from "@/lib/text";

export interface AuditLogRow {
  id: string;
  action: string;
  ipAddress: string;
  metadataJson: string;
  createdAt: string;
  actorName: string;
  targetName: string;
}

export interface SessionRow {
  id: string;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  userName: string;
  userPhone: string;
  userRole: string;
  isCurrent: boolean;
}

export interface StaffRow {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  role: UserRole;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export function AdminSecurityClient({
  initialAuditLogs,
  initialSessions,
  initialStaff,
  currentUserId,
}: {
  initialAuditLogs: AuditLogRow[];
  initialSessions: SessionRow[];
  initialStaff: StaffRow[];
  currentUserId: string;
}) {
  const [subTab, setSubTab] = useState<"audit" | "sessions" | "staff">("audit");

  // Audit filter & live search
  const [actionFilter, setActionFilter] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return initialAuditLogs.filter((l) => {
      if (actionFilter && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.targetName.toLowerCase().includes(q) ||
        l.ipAddress.toLowerCase().includes(q) ||
        l.metadataJson.toLowerCase().includes(q)
      );
    });
  }, [initialAuditLogs, actionFilter, auditSearch]);

  // Sessions
  const [sessions, setSessions] = useState(initialSessions);
  const handleRevokeSession = async (sessionId: string) => {
    const res = await fetch("/api/admin/security/sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    }
  };

  // Staff RBAC
  const [staff, setStaff] = useState(initialStaff);
  const [staffForm, setStaffForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    role: "SALES_STAFF" as UserRole,
  });
  const [staffMsg, setStaffMsg] = useState("");
  const [newStaffCreds, setNewStaffCreds] = useState<{
    fullName: string;
    phone: string;
    tempPassword: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffMsg("");
    setNewStaffCreds(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(staffForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setStaffMsg(data.error || "Không thể tạo nhân viên");
      return;
    }
    setStaff((prev) => [
      {
        ...data.staff,
        email: data.staff.email || "",
        lastLoginAt: null,
      },
      ...prev,
    ]);
    setNewStaffCreds({
      fullName: data.staff.fullName,
      phone: data.staff.phone,
      tempPassword: data.tempPassword,
    });
    setStaffForm({ fullName: "", phone: "", email: "", role: "SALES_STAFF" });
    setStaffMsg("Đã tạo tài khoản nhân viên nội bộ!");
  };

  const handleStaffPatch = async (
    id: string,
    payload: { action?: "SUSPEND" | "ACTIVATE" | "UPDATE_ROLE"; role?: UserRole }
  ) => {
    const res = await fetch("/api/admin/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    if (res.ok) {
      setStaff((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          if (payload.action === "SUSPEND") return { ...s, status: "SUSPENDED" };
          if (payload.action === "ACTIVATE") return { ...s, status: "ACTIVE" };
          if (payload.role) return { ...s, role: payload.role };
          return s;
        })
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Bảo mật, Phiên đăng nhập & Phân quyền RBAC
          </h1>
          <p className="text-xs text-slate-500">
            Tra cứu nhật ký kiểm toán, giám sát thiết bị đăng nhập và phân quyền nhân viên nội bộ
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
          {[
            { id: "audit", label: `Audit Log (${initialAuditLogs.length})`, icon: ShieldCheck },
            { id: "sessions", label: `Phiên (${sessions.length})`, icon: Monitor },
            { id: "staff", label: `Nhân viên (${staff.length})`, icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as "audit" | "sessions" | "staff")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold ${
                  subTab === t.id
                    ? "bg-teal-700 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-tab 1: Audit Log */}
      {subTab === "audit" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 text-xs">
            <span className="font-semibold text-slate-600">
              Hiển thị {filteredLogs.length} / {initialAuditLogs.length} sự kiện gần nhất
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Tìm mã đơn, SKU, nhân viên, IP..."
                className="w-52 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700"
              >
                <option value="">Tất cả hành động</option>
                <option value="LOGIN_SUCCESS">LOGIN_SUCCESS</option>
                <option value="LOGIN_FAILED">LOGIN_FAILED</option>
                <option value="LOGIN_LOCKED">LOGIN_LOCKED</option>
                <option value="LOGOUT">LOGOUT</option>
                <option value="FIRST_PASSWORD_CHANGED">FIRST_PASSWORD_CHANGED</option>
                <option value="PASSWORD_CHANGED">PASSWORD_CHANGED</option>
                <option value="ADMIN_CREATED_ACCOUNT">ADMIN_CREATED_ACCOUNT</option>
                <option value="ADMIN_UPDATED_ACCOUNT">ADMIN_UPDATED_ACCOUNT</option>
                <option value="ADMIN_SUSPENDED_ACCOUNT">ADMIN_SUSPENDED_ACCOUNT</option>
                <option value="ORDER_ADMIN_CONFIRMED">ORDER_ADMIN_CONFIRMED</option>
                <option value="ADMIN_UPDATED_ORDER">ADMIN_UPDATED_ORDER</option>
                <option value="ADMIN_CANCELLED_ORDER">ADMIN_CANCELLED_ORDER</option>
                <option value="ADMIN_BULK_ORDER_STATUS">ADMIN_BULK_ORDER_STATUS</option>
                <option value="ADMIN_UPDATED_VARIANT">ADMIN_UPDATED_VARIANT</option>
                <option value="ADMIN_BULK_INVENTORY_UPDATE">ADMIN_BULK_INVENTORY_UPDATE</option>
                <option value="ADMIN_IMPORTED_INVENTORY">ADMIN_IMPORTED_INVENTORY</option>
                <option value="ADMIN_EXPORTED_INVENTORY">ADMIN_EXPORTED_INVENTORY</option>
                <option value="ADMIN_UPDATED_SETTINGS">ADMIN_UPDATED_SETTINGS</option>
                <option value="ADMIN_TESTED_TELEGRAM">ADMIN_TESTED_TELEGRAM</option>
                <option value="INVOICE_REQUESTED">INVOICE_REQUESTED</option>
                <option value="INVOICE_UPLOADED">INVOICE_UPLOADED</option>
              </select>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Thời gian</th>
                    <th className="px-3 py-2.5">Hành động</th>
                    <th className="px-3 py-2.5">Người thực hiện</th>
                    <th className="px-3 py-2.5">Đối tượng / Chi tiết</th>
                    <th className="px-3 py-2.5">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">
                        {formatDateTimeVN(l.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            l.action.includes("FAILED") ||
                            l.action.includes("LOCKED") ||
                            l.action.includes("SUSPENDED")
                              ? "bg-rose-100 text-rose-800"
                              : l.action.includes("INVOICE")
                                ? "bg-amber-100 text-amber-800"
                                : "bg-teal-50 text-teal-800"
                          }`}
                        >
                          {l.action}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-800">
                        {l.actorName || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {l.targetName || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {l.ipAddress || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Active Sessions */}
      {subTab === "sessions" && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="divide-y divide-slate-100 text-xs">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <span>{s.userName}</span>
                    <span className="font-mono text-slate-500">({s.userPhone})</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {s.userRole}
                    </span>
                    {s.isCurrent && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Phiên của bạn
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {s.deviceLabel} · IP: {s.ipAddress || "—"} · Hoạt động:{" "}
                    {formatDateTimeVN(s.lastActiveAt)}
                  </div>
                </div>

                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Thu hồi phiên
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Staff RBAC */}
      {subTab === "staff" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <UserPlus className="h-4 w-4 text-teal-700" />
              Thêm Nhân viên nội bộ (RBAC)
            </h2>

            {newStaffCreds && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex items-center justify-between font-bold text-emerald-900">
                  <span>Tài khoản {newStaffCreds.fullName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `SĐT: ${newStaffCreds.phone} | MK tạm: ${newStaffCreds.tempPassword}`
                      );
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 text-[10px] text-white"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy
                  </button>
                </div>
                <div className="mt-1 font-mono text-[11px] text-emerald-800">
                  SĐT: {newStaffCreds.phone} · MK: {newStaffCreds.tempPassword}
                </div>
              </div>
            )}

            <form onSubmit={handleCreateStaff} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Họ tên nhân viên *"
                value={staffForm.fullName}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, fullName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="tel"
                required
                placeholder="SĐT đăng nhập *"
                value={staffForm.phone}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, phone: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              <select
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, role: e.target.value as UserRole })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
              >
                <option value="SALES_STAFF">Nhân viên Sale / CSKH (Đơn hàng & Đại lý)</option>
                <option value="ACCOUNTANT">Kế toán (Xác nhận cọc & HĐĐT PDF)</option>
                <option value="WAREHOUSE_STAFF">Thủ kho (Kho hàng & Đóng gói)</option>
                <option value="ADMIN">Quản trị viên (Toàn quyền)</option>
              </select>
              {staffMsg && (
                <div className="rounded-lg bg-teal-50 px-3 py-2 font-semibold text-teal-800">
                  {staffMsg}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-700 py-2.5 font-bold text-white hover:bg-teal-800"
              >
                Tạo tài khoản nhân viên
              </button>
            </form>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="divide-y divide-slate-100 text-xs">
              {staff.map((st) => {
                const isSelf = st.id === currentUserId;
                const isSuspended = st.status === "SUSPENDED";
                return (
                  <div
                    key={st.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-bold text-slate-900">
                        <span>{st.fullName}</span>
                        {isSelf && (
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] text-teal-800">
                            Bạn
                          </span>
                        )}
                        {isSuspended && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700">
                            Đang khóa
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {st.phone} · {ROLE_LABELS[st.role]}
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex items-center gap-2">
                        <select
                          value={st.role}
                          onChange={(e) =>
                            handleStaffPatch(st.id, {
                              action: "UPDATE_ROLE",
                              role: e.target.value as UserRole,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="SALES_STAFF">Sale / CSKH</option>
                          <option value="ACCOUNTANT">Kế toán</option>
                          <option value="WAREHOUSE_STAFF">Thủ kho</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handleStaffPatch(st.id, {
                              action: isSuspended ? "ACTIVATE" : "SUSPEND",
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            isSuspended
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {isSuspended ? (
                            <>
                              <Unlock className="h-3 w-3" />
                              Mở
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" />
                              Khóa
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
