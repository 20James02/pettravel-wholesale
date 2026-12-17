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
  Sliders,
  Crown,
  KeyRound,
} from "lucide-react";
import {
  ASSIGNABLE_STAFF_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type AdminPermission,
  type UserRole,
} from "@/lib/rbac";
import {
  ADMIN_TAG_COLORS,
  getAdminTagStyle,
  type AdminTagColor,
} from "@/lib/admin-scope";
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
  ownerBranchTag?: string;
  customPermissions: AdminPermission[] | null;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export interface AdminBranchRow {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  isSuperAdmin: boolean;
  status: string;
  lastLoginAt: string | null;
  refSlug: string;
  tagName: string;
  tagColor: string;
  isLinkActive: boolean;
  customerCount: number;
  staffCount: number;
}

export function AdminSecurityClient({
  initialAuditLogs,
  initialSessions,
  initialStaff,
  initialAdminBranches = [],
  isSuperAdmin = false,
  currentUserId,
}: {
  initialAuditLogs: AuditLogRow[];
  initialSessions: SessionRow[];
  initialStaff: StaffRow[];
  initialAdminBranches?: AdminBranchRow[];
  isSuperAdmin?: boolean;
  currentUserId: string;
}) {
  const [subTab, setSubTab] = useState<"staff" | "admins" | "audit" | "sessions">(
    "staff"
  );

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

  // Staff RBAC (strictly scoped to staff created by current Admin)
  const [staff, setStaff] = useState(initialStaff);
  const [staffForm, setStaffForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    role: "SALES_STAFF" as "SALES_STAFF" | "ACCOUNTANT" | "WAREHOUSE_STAFF",
    useCustomPermissions: false,
    customPermissions: ROLE_PERMISSIONS.SALES_STAFF as AdminPermission[],
  });
  const [editingPermStaffId, setEditingPermStaffId] = useState<string | null>(null);
  const [editingPerms, setEditingPerms] = useState<AdminPermission[]>([]);
  const [staffMsg, setStaffMsg] = useState("");
  const [newStaffCreds, setNewStaffCreds] = useState<{
    fullName: string;
    phone: string;
    tempPassword: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Super Admin: Multi-Admin Branches
  const [adminBranches, setAdminBranches] = useState(initialAdminBranches);
  const [adminForm, setAdminForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    refSlug: "",
    tagName: "",
    tagColor: "blue" as AdminTagColor,
  });
  const [adminMsg, setAdminMsg] = useState("");
  const [newAdminCreds, setNewAdminCreds] = useState<{
    fullName: string;
    phone: string;
    tempPassword: string;
    refSlug: string;
  } | null>(null);
  const [copiedBranchId, setCopiedBranchId] = useState<string | null>(null);
  const [resetPwdInfo, setResetPwdInfo] = useState<{
    fullName: string;
    phone: string;
    tempPassword: string;
  } | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const handleResetPassword = async (id: string, fullName: string) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Reset mật khẩu tài khoản "${fullName}"? Toàn bộ phiên đăng nhập cũ của tài khoản này sẽ bị đăng xuất ngay lập tức.`
      )
    ) {
      return;
    }
    setResetPwdInfo(null);
    const res = await fetch("/api/admin/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "RESET_PASSWORD" }),
    });
    const data = await res.json();
    if (res.ok && data.tempPassword) {
      setResetPwdInfo({
        fullName: data.fullName || fullName,
        phone: data.phone || "",
        tempPassword: data.tempPassword,
      });
    }
  };

  const toggleCreatePerm = (perm: AdminPermission) => {
    setStaffForm((prev) => ({
      ...prev,
      customPermissions: prev.customPermissions.includes(perm)
        ? prev.customPermissions.filter((p) => p !== perm)
        : [...prev.customPermissions, perm],
    }));
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffMsg("");
    setNewStaffCreds(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: staffForm.fullName,
        phone: staffForm.phone,
        email: staffForm.email,
        role: staffForm.role,
        customPermissions: staffForm.useCustomPermissions
          ? staffForm.customPermissions
          : undefined,
      }),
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
        customPermissions: data.staff.customPermissions || null,
        lastLoginAt: null,
      },
      ...prev,
    ]);
    setNewStaffCreds({
      fullName: data.staff.fullName,
      phone: data.staff.phone,
      tempPassword: data.tempPassword,
    });
    setStaffForm({
      fullName: "",
      phone: "",
      email: "",
      role: "SALES_STAFF",
      useCustomPermissions: false,
      customPermissions: ROLE_PERMISSIONS.SALES_STAFF,
    });
    setStaffMsg("Đã tạo tài khoản nhân viên thuộc nhánh của bạn!");
  };

  const handleStaffPatch = async (
    id: string,
    payload: {
      action?: "SUSPEND" | "ACTIVATE" | "UPDATE_ROLE" | "UPDATE_PERMISSIONS";
      role?: UserRole;
      customPermissions?: AdminPermission[] | null;
    }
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
          if (payload.action === "UPDATE_PERMISSIONS") {
            return { ...s, customPermissions: payload.customPermissions || null };
          }
          if (payload.role) return { ...s, role: payload.role };
          return s;
        })
      );
      if (payload.action === "UPDATE_PERMISSIONS") {
        setEditingPermStaffId(null);
      }
    }
  };

  const handleCreateAdminBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMsg("");
    setNewAdminCreds(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: adminForm.fullName,
        phone: adminForm.phone,
        email: adminForm.email,
        role: "ADMIN",
        refSlug: adminForm.refSlug,
        tagName: adminForm.tagName,
        tagColor: adminForm.tagColor,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAdminMsg(data.error || "Không thể tạo Admin nhánh");
      return;
    }
    const prof = data.staff.adminProfile || {
      refSlug: adminForm.refSlug || "",
      tagName: adminForm.tagName || adminForm.fullName,
      tagColor: adminForm.tagColor,
    };
    setAdminBranches((prev) => [
      ...prev,
      {
        id: data.staff.id,
        fullName: data.staff.fullName,
        phone: data.staff.phone,
        email: data.staff.email || "",
        isSuperAdmin: false,
        status: "ACTIVE",
        lastLoginAt: null,
        refSlug: prof.refSlug,
        tagName: prof.tagName,
        tagColor: prof.tagColor,
        isLinkActive: true,
        customerCount: 0,
        staffCount: 0,
      },
    ]);
    setNewAdminCreds({
      fullName: data.staff.fullName,
      phone: data.staff.phone,
      tempPassword: data.tempPassword,
      refSlug: prof.refSlug,
    });
    setAdminForm({
      fullName: "",
      phone: "",
      email: "",
      refSlug: "",
      tagName: "",
      tagColor: "blue",
    });
    setAdminMsg("Đã tạo Admin nhánh mới cùng link điều hướng riêng!");
  };

  const handleAdminBranchToggle = async (
    id: string,
    nextAction: "SUSPEND" | "ACTIVATE"
  ) => {
    const res = await fetch("/api/admin/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: nextAction }),
    });
    if (res.ok) {
      setAdminBranches((prev) =>
        prev.map((a) =>
          a.id === id
            ? { ...a, status: nextAction === "SUSPEND" ? "SUSPENDED" : "ACTIVE" }
            : a
        )
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Nhân sự, Multi-Admin &amp; Bảo mật RBAC
          </h1>
          <p className="text-xs text-slate-500">
            Mỗi Admin tự tạo, quản lý và phân quyền chi tiết cho nhân viên thuộc nhánh mình (cách ly hoàn toàn giữa các Admin)
          </p>
        </div>

        <div className="flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs">
          {[
            {
              id: "staff",
              label: isSuperAdmin
                ? `Toàn bộ nhân viên (${staff.length})`
                : `Nhân viên của tôi (${staff.length})`,
              icon: Users,
            },
            ...(isSuperAdmin
              ? [
                  {
                    id: "admins",
                    label: `Các Admin nhánh (${adminBranches.length})`,
                    icon: Crown,
                  },
                ]
              : []),
            { id: "audit", label: `Audit Log (${initialAuditLogs.length})`, icon: ShieldCheck },
            { id: "sessions", label: `Phiên (${sessions.length})`, icon: Monitor },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setSubTab(t.id as "staff" | "admins" | "audit" | "sessions")
                }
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

      {resetPwdInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div>
            <div className="font-bold">
              Đã reset mật khẩu mới cho {resetPwdInfo.fullName} ({resetPwdInfo.phone})
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-teal-800">
              Mật khẩu tạm: {resetPwdInfo.tempPassword}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(
                  `SĐT: ${resetPwdInfo.phone} | MK mới: ${resetPwdInfo.tempPassword}`
                );
                setCopiedReset(true);
                setTimeout(() => setCopiedReset(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-3 py-1.5 font-bold text-white hover:bg-amber-800"
            >
              {copiedReset ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedReset ? "Đã copy" : "Copy MK mới"}
            </button>
            <button
              type="button"
              onClick={() => setResetPwdInfo(null)}
              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-semibold text-amber-800"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Sub-tab 1: My Staff RBAC */}
      {subTab === "staff" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <UserPlus className="h-4 w-4 text-teal-700" />
              Tạo Nhân viên thuộc nhánh của bạn
            </h2>
            <p className="text-[11px] text-slate-500">
              Nhân viên bạn tạo ra chỉ thấy khách đăng ký &amp; đại lý của nhánh bạn và chỉ xử lý được đơn thuộc nhánh bạn.
            </p>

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
                onChange={(e) => {
                  const nextRole = e.target.value as
                    | "SALES_STAFF"
                    | "ACCOUNTANT"
                    | "WAREHOUSE_STAFF";
                  setStaffForm({
                    ...staffForm,
                    role: nextRole,
                    customPermissions: ROLE_PERMISSIONS[nextRole],
                  });
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
              >
                <option value="SALES_STAFF">Nhân viên Sale / CSKH (Đơn hàng &amp; Đại lý)</option>
                <option value="ACCOUNTANT">Kế toán (Xác nhận cọc &amp; HĐĐT PDF)</option>
                <option value="WAREHOUSE_STAFF">Thủ kho (Kho hàng &amp; Đóng gói)</option>
              </select>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={staffForm.useCustomPermissions}
                    onChange={(e) =>
                      setStaffForm({
                        ...staffForm,
                        useCustomPermissions: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  Tùy chỉnh phân quyền chi tiết cho nhân viên này
                </label>
                {staffForm.useCustomPermissions && (
                  <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
                    {ASSIGNABLE_STAFF_PERMISSIONS.map((perm) => (
                      <label
                        key={perm}
                        className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={staffForm.customPermissions.includes(perm)}
                          onChange={() => toggleCreatePerm(perm)}
                          className="h-3.5 w-3.5 rounded accent-teal-700"
                        />
                        {PERMISSION_LABELS[perm]}
                      </label>
                    ))}
                  </div>
                )}
              </div>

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
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-xs font-bold text-slate-700">
              Danh sách nhân viên do bạn tạo &amp; quản lý ({staff.length})
            </div>
            {staff.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Bạn chưa tạo nhân viên nào cho nhánh của mình. Hãy điền thông tin ở cột bên trái để thêm nhân viên.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {staff.map((st) => {
                  const isSuspended = st.status === "SUSPENDED";
                  const isEditingPerms = editingPermStaffId === st.id;
                  const effectivePerms =
                    st.customPermissions && st.customPermissions.length > 0
                      ? st.customPermissions
                      : ROLE_PERMISSIONS[st.role];
                  return (
                    <div key={st.id} className="space-y-2.5 px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                            <span>{st.fullName}</span>
                            {isSuperAdmin && st.ownerBranchTag && (
                              <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                                Nhánh: {st.ownerBranchTag}
                              </span>
                            )}
                            {st.customPermissions && st.customPermissions.length > 0 && (
                              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] text-violet-800">
                                Quyền tùy chỉnh ({st.customPermissions.length})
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

                        <div className="flex flex-wrap items-center gap-2">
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
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingPerms) {
                                setEditingPermStaffId(null);
                              } else {
                                setEditingPermStaffId(st.id);
                                setEditingPerms([...effectivePerms]);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-800 hover:bg-violet-100"
                          >
                            <Sliders className="h-3 w-3" />
                            Phân quyền
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(st.id, st.fullName)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset MK
                          </button>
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
                                <Unlock className="h-3 w-3" /> Mở
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3" /> Khóa
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isEditingPerms && (
                        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-2.5">
                          <div className="text-[11px] font-bold text-violet-900">
                            Chọn các quyền được phép cho {st.fullName}:
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {ASSIGNABLE_STAFF_PERMISSIONS.map((perm) => (
                              <label
                                key={perm}
                                className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={editingPerms.includes(perm)}
                                  onChange={() =>
                                    setEditingPerms((prev) =>
                                      prev.includes(perm)
                                        ? prev.filter((p) => p !== perm)
                                        : [...prev, perm]
                                    )
                                  }
                                  className="h-3.5 w-3.5 rounded accent-violet-700"
                                />
                                {PERMISSION_LABELS[perm]}
                              </label>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleStaffPatch(st.id, {
                                  action: "UPDATE_PERMISSIONS",
                                  customPermissions: editingPerms,
                                })
                              }
                              className="rounded-lg bg-violet-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-violet-800"
                            >
                              Lưu phân quyền
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleStaffPatch(st.id, {
                                  action: "UPDATE_PERMISSIONS",
                                  customPermissions: null,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                            >
                              Về mặc định vai trò
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Super Admin — Manage Admin Branches */}
      {subTab === "admins" && isSuperAdmin && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-teal-200 bg-white p-5 text-xs lg:col-span-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Crown className="h-4 w-4 text-amber-600" />
              Cấp tài khoản Admin nhánh mới
            </h2>
            <p className="text-[11px] text-slate-500">
              Mỗi Admin nhánh có link điều hướng riêng, thông tin liên hệ riêng, Telegram thông báo riêng, danh sách đại lý riêng và tự quản lý nhân viên của mình.
            </p>

            {newAdminCreds && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-1">
                <div className="font-bold text-emerald-900">
                  Đã tạo Admin: {newAdminCreds.fullName}
                </div>
                <div className="font-mono text-[11px] text-emerald-800">
                  SĐT: {newAdminCreds.phone} · MK tạm: {newAdminCreds.tempPassword}
                </div>
                <div className="font-mono text-[11px] text-teal-800">
                  Link riêng: /r/{newAdminCreds.refSlug}
                </div>
              </div>
            )}

            <form onSubmit={handleCreateAdminBranch} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Họ tên Admin nhánh *"
                value={adminForm.fullName}
                onChange={(e) =>
                  setAdminForm({ ...adminForm, fullName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="tel"
                required
                placeholder="SĐT đăng nhập *"
                value={adminForm.phone}
                onChange={(e) =>
                  setAdminForm({ ...adminForm, phone: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              <input
                type="text"
                placeholder="Mã link riêng (VD: admin-nam, team-hcm) — để trống tự sinh"
                value={adminForm.refSlug}
                onChange={(e) =>
                  setAdminForm({
                    ...adminForm,
                    refSlug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
              <input
                type="text"
                placeholder="Tên Tag cố định gắn đơn (VD: Team Nam)"
                value={adminForm.tagName}
                onChange={(e) =>
                  setAdminForm({ ...adminForm, tagName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(ADMIN_TAG_COLORS) as AdminTagColor[]).map((c) => {
                  const style = ADMIN_TAG_COLORS[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAdminForm({ ...adminForm, tagColor: c })}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        style.badgeClass
                      } ${adminForm.tagColor === c ? "ring-2 ring-slate-900" : "opacity-70"}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                      {style.label}
                    </button>
                  );
                })}
              </div>
              {adminMsg && (
                <div className="rounded-lg bg-teal-50 px-3 py-2 font-semibold text-teal-800">
                  {adminMsg}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-700 py-2.5 font-bold text-white hover:bg-teal-800"
              >
                Tạo Admin nhánh mới
              </button>
            </form>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-xs font-bold text-slate-700">
              Toàn bộ các nhánh Admin trong hệ thống ({adminBranches.length})
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {adminBranches.map((ab) => {
                const style = getAdminTagStyle(ab.tagColor);
                const isSelf = ab.id === currentUserId;
                const isSuspended = ab.status === "SUSPENDED";
                return (
                  <div
                    key={ab.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                        <span>{ab.fullName}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                          {ab.tagName}
                        </span>
                        {ab.isSuperAdmin && (
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-white">
                            Super Admin
                          </span>
                        )}
                        {isSuspended && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700">
                            Đang khóa
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        <span className="font-mono">{ab.phone}</span> · Link:{" "}
                        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-teal-700">
                          /r/{ab.refSlug}
                        </code>{" "}
                        · {ab.customerCount} đại lý · {ab.staffCount} nhân viên
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window === "undefined") return;
                          navigator.clipboard.writeText(
                            `${window.location.origin}/r/${ab.refSlug}`
                          );
                          setCopiedBranchId(ab.id);
                          setTimeout(() => setCopiedBranchId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                      >
                        {copiedBranchId === ab.id ? (
                          <>
                            <Check className="h-3 w-3" /> Đã copy
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy link
                          </>
                        )}
                      </button>
                      {!isSelf && !ab.isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(ab.id, ab.fullName)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                          >
                            <KeyRound className="h-3 w-3" /> Reset MK
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAdminBranchToggle(
                                ab.id,
                                isSuspended ? "ACTIVATE" : "SUSPEND"
                              )
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                              isSuspended
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                            }`}
                          >
                            {isSuspended ? (
                              <>
                                <Unlock className="h-3 w-3" /> Mở
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3" /> Khóa
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Audit Log */}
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
                <option value="ADMIN_CREATED_ACCOUNT">ADMIN_CREATED_ACCOUNT</option>
                <option value="ADMIN_UPDATED_ACCOUNT">ADMIN_UPDATED_ACCOUNT</option>
                <option value="ADMIN_UPDATED_OWN_PROFILE">ADMIN_UPDATED_OWN_PROFILE</option>
                <option value="ORDER_ADMIN_CONFIRMED">ORDER_ADMIN_CONFIRMED</option>
                <option value="ADMIN_UPDATED_ORDER">ADMIN_UPDATED_ORDER</option>
                <option value="ADMIN_CANCELLED_ORDER">ADMIN_CANCELLED_ORDER</option>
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

      {/* Sub-tab 4: Active Sessions */}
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
    </div>
  );
}
