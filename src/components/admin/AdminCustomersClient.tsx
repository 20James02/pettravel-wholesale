"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  UserPlus,
  Search,
  Copy,
  Check,
  KeyRound,
  Lock,
  Unlock,
  MessageCircle,
  X,
  Save,
  FileText,
  Crown,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";
import { LOYALTY_TIERS, resolveCustomerTier } from "@/lib/loyalty";

export interface AdminDealerRow {
  id: string;
  email: string;
  phone: string;
  zaloPhone: string;
  fullName: string;
  shopName: string;
  address: string;
  businessType: string;
  businessName: string;
  taxCode: string;
  taxAddress: string;
  invoiceEmail: string;
  internalNote: string;
  assignedStaffId?: string;
  loyaltyTier: string;
  allowBelowMinOrder: boolean;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt?: string;
  orderCount: number;
  totalSpent: number;
}

export function AdminCustomersClient({
  initialCustomers,
  staffList = [],
}: {
  initialCustomers: AdminDealerRow[];
  staffList?: Array<{ id: string; fullName: string; role: string }>;
}) {
  const staffMap = useMemo(
    () => new Map(staffList.map((s) => [s.id, s.fullName])),
    [staffList]
  );
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [newCustomer, setNewCustomer] = useState({
    phone: "",
    email: "",
    password: "",
    fullName: "",
    shopName: "",
    address: "",
    businessName: "",
    taxCode: "",
  });
  const [msg, setMsg] = useState("");
  const [createdCreds, setCreatedCreds] = useState<{
    shopName: string;
    phone: string;
    tempPassword: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Detail Drawer
  const [selected, setSelected] = useState<AdminDealerRow | null>(null);
  const [savingDetail, setSavingDetail] = useState(false);
  const [detailMsg, setDetailMsg] = useState("");

  const tierCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of customers) {
      const { meta } = resolveCustomerTier(c.loyaltyTier, c.totalSpent);
      map[meta.key] = (map[meta.key] || 0) + 1;
    }
    return map;
  }, [customers]);

  const filtered = useMemo(() => {
    const q = normalizeVietnamese(search.trim());
    return customers.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (tierFilter) {
        const { meta } = resolveCustomerTier(c.loyaltyTier, c.totalSpent);
        if (meta.key !== tierFilter) return false;
      }
      if (q) {
        const hay = normalizeVietnamese(
          `${c.shopName} ${c.fullName} ${c.phone} ${c.zaloPhone} ${c.taxCode} ${c.businessName}`
        );
        return hay.includes(q);
      }
      return true;
    });
  }, [customers, search, statusFilter, tierFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setCreatedCreds(null);
    const res = await fetch("/api/admin/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...newCustomer, mustChangePassword: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Không thể tạo tài khoản");
      return;
    }
    const added: AdminDealerRow = {
      ...data.customer,
      email: data.customer.email || "",
      zaloPhone: data.customer.zaloPhone || data.customer.phone,
      internalNote: "",
      loyaltyTier: "AUTO",
      allowBelowMinOrder: false,
      lastLoginAt: null,
      orderCount: Number(data.linkedOrdersCount || 0),
      totalSpent: 0,
    };
    setCustomers((prev) => [added, ...prev]);
    if (Number(data.linkedOrdersCount || 0) > 0) {
      setMsg(
        `Đã tạo tài khoản ${added.shopName} và tự động gắn ${data.linkedOrdersCount} đơn hàng cũ theo SĐT ${added.phone}!`
      );
    }
    setCreatedCreds({
      shopName: added.shopName,
      phone: added.phone,
      tempPassword: data.tempPassword,
    });
    setNewCustomer({
      phone: "",
      email: "",
      password: "",
      fullName: "",
      shopName: "",
      address: "",
      businessName: "",
      taxCode: "",
    });
    setShowCreate(false);
    setMsg("Đã tạo tài khoản đại lý thành công!");
  };

  const handleAction = async (
    c: AdminDealerRow,
    action: "SUSPEND" | "ACTIVATE" | "RESET_PASSWORD"
  ) => {
    setMsg("");
    const res = await fetch(`/api/admin/customers/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Thao tác thất bại");
      return;
    }
    if (action === "SUSPEND" || action === "ACTIVATE") {
      const nextStatus = action === "SUSPEND" ? "SUSPENDED" : "ACTIVE";
      setCustomers((prev) =>
        prev.map((x) => (x.id === c.id ? { ...x, status: nextStatus } : x))
      );
      if (selected?.id === c.id) {
        setSelected({ ...selected, status: nextStatus });
      }
      setMsg(
        action === "SUSPEND"
          ? `Đã khóa tài khoản ${c.shopName} và thu hồi phiên đăng nhập.`
          : `Đã mở khóa tài khoản ${c.shopName}.`
      );
    } else if (action === "RESET_PASSWORD" && data.tempPassword) {
      setCustomers((prev) =>
        prev.map((x) =>
          x.id === c.id ? { ...x, mustChangePassword: true } : x
        )
      );
      setCreatedCreds({
        shopName: c.shopName,
        phone: c.phone,
        tempPassword: data.tempPassword,
      });
      setMsg(`Đã cấp lại mật khẩu tạm cho ${c.shopName}.`);
    }
  };

  const handleSaveDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingDetail(true);
    setDetailMsg("");
    try {
      const res = await fetch(`/api/admin/customers/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_INFO",
          phone: selected.phone,
          fullName: selected.fullName,
          shopName: selected.shopName,
          zaloPhone: selected.zaloPhone,
          address: selected.address,
          businessType: selected.businessType,
          businessName: selected.businessName,
          taxCode: selected.taxCode,
          taxAddress: selected.taxAddress,
          invoiceEmail: selected.invoiceEmail,
          internalNote: selected.internalNote,
          assignedStaffId: selected.assignedStaffId || null,
          loyaltyTier: selected.loyaltyTier || "AUTO",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDetailMsg(data.error || "Không thể lưu hồ sơ");
        return;
      }
      const updatedPhone = data.customer?.phone || selected.phone;
      const nextSelected = { ...selected, phone: updatedPhone };
      setSelected(nextSelected);
      setCustomers((prev) =>
        prev.map((x) => (x.id === selected.id ? { ...x, ...nextSelected } : x))
      );
      setDetailMsg("Đã cập nhật hồ sơ đại lý!");
    } finally {
      setSavingDetail(false);
    }
  };

  const copyZaloCreds = () => {
    if (!createdCreds) return;
    const text = `Chào ${createdCreds.shopName}, LyePet WholeSale đã tạo tài khoản sỉ cho bạn:\n- SĐT đăng nhập: ${createdCreds.phone}\n- Mật khẩu tạm: ${createdCreds.tempPassword}\n(Vui lòng đăng nhập và đổi mật khẩu mới ở lần đầu tiên để xem giá sỉ và đặt hàng)`;
    navigator.clipboard?.writeText(text);
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 1800);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Quản lý Đại lý & CRM ({filtered.length}/{customers.length})
          </h1>
          <p className="text-xs text-slate-500">
            Cấp tài khoản đăng nhập bằng SĐT, quản lý hồ sơ Hộ kinh doanh / MST, ghi chú chăm sóc và bảo mật
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
        >
          <UserPlus className="h-4 w-4" />
          {showCreate ? "Đóng form" : "Cấp tài khoản đại lý mới"}
        </button>
      </div>

      {createdCreds && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
          <div>
            <div className="font-bold text-emerald-900">
              Thông tin đăng nhập gửi Zalo cho {createdCreds.shopName}
            </div>
            <div className="mt-1 font-mono text-emerald-800">
              SĐT: <strong>{createdCreds.phone}</strong> · Mật khẩu tạm:{" "}
              <strong>{createdCreds.tempPassword}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={copyZaloCreds}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            {copiedCreds ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Đã copy gửi Zalo
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy tin nhắn gửi Zalo
              </>
            )}
          </button>
        </div>
      )}

      {msg && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-semibold text-teal-800">
          {msg}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-teal-200 bg-white p-5 text-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="tel"
            required
            placeholder="SĐT đăng nhập *"
            value={newCustomer.phone}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, phone: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <input
            type="text"
            placeholder="MK tạm (trống = tự sinh)"
            value={newCustomer.password}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, password: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <input
            type="text"
            required
            placeholder="Tên cửa hàng / Shop *"
            value={newCustomer.shopName}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, shopName: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            type="text"
            required
            placeholder="Họ tên chủ shop *"
            value={newCustomer.fullName}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, fullName: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            type="text"
            required
            placeholder="Địa chỉ giao hàng *"
            value={newCustomer.address}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, address: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2 sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Tên Hộ KD / Công ty (HĐĐT)"
            value={newCustomer.businessName}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, businessName: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            type="text"
            placeholder="Mã số thuế (10/13 số)"
            value={newCustomer.taxCode}
            onChange={(e) =>
              setNewCustomer({ ...newCustomer, taxCode: e.target.value })
            }
            className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-5 py-2.5 font-bold text-white hover:bg-teal-800"
            >
              Tạo tài khoản & Sinh mật khẩu tạm
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo SĐT, tên shop, chủ shop, MST..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="SUSPENDED">Đang khóa</option>
        </select>
      </div>

      {/* Loyalty Tier Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTierFilter("")}
          className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-bold transition-colors ${
            !tierFilter
              ? "bg-slate-900 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:border-teal-600"
          }`}
        >
          Tất cả hạng ({customers.length})
        </button>
        {[...LOYALTY_TIERS].reverse().map((tier) => (
          <button
            key={tier.key}
            type="button"
            onClick={() =>
              setTierFilter((cur) => (cur === tier.key ? "" : tier.key))
            }
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
              tierFilter === tier.key
                ? "border-teal-700 bg-teal-700 text-white"
                : tier.badgeClass
            }`}
          >
            <Crown className="h-3 w-3" />
            {tier.label} ({tierCounts[tier.key] || 0})
          </button>
        ))}
      </div>

      {/* Dealers List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="divide-y divide-slate-100">
          {filtered.map((c) => {
            const isSuspended = c.status === "SUSPENDED";
            const { meta: tierMeta, isManual: isManualTier } =
              resolveCustomerTier(c.loyaltyTier, c.totalSpent);
            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs hover:bg-slate-50/70"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(c);
                        setDetailMsg("");
                      }}
                      className="text-left text-sm font-bold text-slate-900 hover:text-teal-700 hover:underline"
                    >
                      {c.shopName}
                    </button>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${tierMeta.badgeClass}`}
                      title={
                        isManualTier
                          ? "Hạng do Admin chỉ định thủ công"
                          : "Hạng tự động theo tổng doanh số"
                      }
                    >
                      <Crown className="h-2.5 w-2.5" />
                      {tierMeta.label}
                    </span>
                    {isSuspended ? (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        Đang khóa
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Hoạt động
                      </span>
                    )}
                    {c.mustChangePassword && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Chưa đổi MK lần đầu
                      </span>
                    )}
                    {c.allowBelowMinOrder && (
                      <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                        Được đặt &lt; 2tr
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    {c.fullName} ·{" "}
                    <strong className="font-mono text-slate-900">{c.phone}</strong>
                    {c.taxCode ? ` · MST: ${c.taxCode}` : ""}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {c.address}
                    {c.assignedStaffId && staffMap.get(c.assignedStaffId) && (
                      <span className="ml-2 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                        Sale: {staffMap.get(c.assignedStaffId)}
                      </span>
                    )}
                    {c.internalNote && (
                      <span className="ml-2 italic text-amber-700">
                        · Ghi chú: {c.internalNote}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="mr-2 text-right tabular-nums">
                    <div className="font-bold text-teal-700">
                      {formatVnd(c.totalSpent)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {c.orderCount} đơn
                    </div>
                  </div>
                  <a
                    href={`https://zalo.me/${(c.zaloPhone || c.phone).replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-bold text-blue-800 hover:bg-blue-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Zalo
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextVal = !c.allowBelowMinOrder;
                      const res = await fetch(`/api/admin/customers/${c.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "UPDATE_INFO",
                          allowBelowMinOrder: nextVal,
                        }),
                      });
                      if (res.ok) {
                        setCustomers((prev) =>
                          prev.map((x) =>
                            x.id === c.id
                              ? { ...x, allowBelowMinOrder: nextVal }
                              : x
                          )
                        );
                        setMsg(
                          nextVal
                            ? `Đã cho phép ${c.shopName} lên đơn dưới 2 triệu.`
                            : `Đã áp dụng lại mức đơn tối thiểu 2 triệu cho ${c.shopName}.`
                        );
                      }
                    }}
                    title="Tùy chọn dựa vào lịch sử đặt hàng: cho phép đại lý lên đơn dưới mức tối thiểu 2 triệu"
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
                      c.allowBelowMinOrder
                        ? "border-teal-600 bg-teal-700 text-white hover:bg-teal-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700"
                    }`}
                  >
                    {c.allowBelowMinOrder ? "Đang mở < 2tr" : "Mở đặt < 2tr"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(c);
                      setDetailMsg("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Hồ sơ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(c, "RESET_PASSWORD")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:border-amber-400 hover:bg-amber-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Cấp MK
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(c, isSuspended ? "ACTIVATE" : "SUSPEND")
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${
                      isSuspended
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {isSuspended ? (
                      <>
                        <Unlock className="h-3.5 w-3.5" />
                        Mở
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        Khóa
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dealer Detail Drawer */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setSelected(null)}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Hồ sơ đại lý — {selected.shopName}
                </h2>
                <p className="font-mono text-xs text-slate-500">
                  SĐT: {selected.phone} · {selected.orderCount} đơn ·{" "}
                  {formatVnd(selected.totalSpent)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveDetail}
              className="flex-1 space-y-3 overflow-y-auto p-5 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Tên cửa hàng
                  </label>
                  <input
                    type="text"
                    value={selected.shopName}
                    onChange={(e) =>
                      setSelected({ ...selected, shopName: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Chủ shop
                  </label>
                  <input
                    type="text"
                    value={selected.fullName}
                    onChange={(e) =>
                      setSelected({ ...selected, fullName: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    SĐT đăng nhập *
                  </label>
                  <input
                    type="tel"
                    required
                    value={selected.phone}
                    onChange={(e) =>
                      setSelected({ ...selected, phone: e.target.value })
                    }
                    placeholder="09xxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Số Zalo liên hệ
                  </label>
                  <input
                    type="tel"
                    value={selected.zaloPhone}
                    onChange={(e) =>
                      setSelected({ ...selected, zaloPhone: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 font-semibold text-teal-800">
                  <Crown className="h-3.5 w-3.5" />
                  Hạng khách hàng thân thiết
                </label>
                <select
                  value={selected.loyaltyTier || "AUTO"}
                  onChange={(e) =>
                    setSelected({ ...selected, loyaltyTier: e.target.value })
                  }
                  className="w-full rounded-xl border border-teal-300 bg-teal-50/40 px-3 py-2 font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                    <option value="AUTO">
                      Tự động theo doanh số (
                      {resolveCustomerTier("AUTO", selected.totalSpent).meta.label})
                    </option>
                    {LOYALTY_TIERS.map((tier) => (
                      <option key={tier.key} value={tier.key}>
                        Chỉ định: {tier.label} (≥ {formatVnd(tier.minSpent)})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Địa chỉ giao hàng
                </label>
                <input
                  type="text"
                  value={selected.address}
                  onChange={(e) =>
                    setSelected({ ...selected, address: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 font-bold text-teal-800">
                  Thông tin Hộ kinh doanh & Xuất HĐĐT
                </div>
                <div className="space-y-2.5">
                  <input
                    type="text"
                    placeholder="Tên Hộ kinh doanh / Công ty"
                    value={selected.businessName}
                    onChange={(e) =>
                      setSelected({ ...selected, businessName: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Mã số thuế"
                      value={selected.taxCode}
                      onChange={(e) =>
                        setSelected({ ...selected, taxCode: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                    />
                    <input
                      type="email"
                      placeholder="Email nhận HĐĐT"
                      value={selected.invoiceEmail}
                      onChange={(e) =>
                        setSelected({
                          ...selected,
                          invoiceEmail: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Địa chỉ xuất hóa đơn"
                    value={selected.taxAddress}
                    onChange={(e) =>
                      setSelected({ ...selected, taxAddress: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-3">
                {staffList.length > 0 && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Nhân viên Sale phụ trách
                    </label>
                    <select
                      value={selected.assignedStaffId || ""}
                      onChange={(e) =>
                        setSelected({
                          ...selected,
                          assignedStaffId: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800"
                    >
                      <option value="">-- Chưa phân công --</option>
                      {staffList.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-bold text-amber-800">
                    Ghi chú CRM nội bộ (chỉ Admin thấy)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="VD: Chành xe quen, uy tín thanh toán, khách nhập mạnh balo..."
                    value={selected.internalNote}
                    onChange={(e) =>
                      setSelected({ ...selected, internalNote: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              {detailMsg && (
                <div className="rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">
                  {detailMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={savingDetail}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingDetail ? "Đang lưu..." : "Lưu hồ sơ"}
                </button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
