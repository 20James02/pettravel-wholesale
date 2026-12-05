"use client";

import { useMemo, useState } from "react";
import {
  Ticket,
  Megaphone,
  Trash2,
  Send,
  CheckCircle2,
  Users,
  Crown,
  UserCheck,
  Search,
  Copy,
  Check,
  X,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";
import { LOYALTY_TIERS, LOYALTY_TIER_MAP, type LoyaltyTierKey } from "@/lib/loyalty";

export interface AdminVoucherRow {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number | null;
  usageLimit: number | null;
  perUserLimit: number;
  usedCount: number;
  targetScope: string;
  targetTiers: string;
  targetUserIds: string;
  expiresAt: string;
  isActive: boolean;
}

export interface MarketingDealerOption {
  id: string;
  shopName: string;
  fullName: string;
  phone: string;
  tierKey: string;
  tierLabel: string;
}

type TargetScope = "ALL" | "TIER" | "SPECIFIC_USERS";

export function AdminMarketingClient({
  initialVouchers,
  activeDealerCount,
  dealers = [],
}: {
  initialVouchers: AdminVoucherRow[];
  activeDealerCount: number;
  dealers?: MarketingDealerOption[];
}) {
  const [vouchers, setVouchers] = useState(initialVouchers);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voucher creation form
  const [vForm, setVForm] = useState({
    code: "",
    title: "",
    description: "",
    discountType: "FIXED",
    discountValue: "100000",
    minOrderValue: "3000000",
    maxDiscount: "",
    usageLimit: "",
    perUserLimit: "1",
    expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
    targetScope: "ALL" as TargetScope,
    targetTiers: [] as string[],
    targetUserIds: [] as string[],
    sendNotification: true,
  });
  const [vDealerSearch, setVDealerSearch] = useState("");
  const [vCreating, setVCreating] = useState(false);
  const [vMsg, setVMsg] = useState("");

  // Broadcast / Private Promo Notification state
  const [bTitle, setBTitle] = useState("");
  const [bMessage, setBMessage] = useState("");
  const [bLink, setBLink] = useState("/");
  const [bScope, setBScope] = useState<TargetScope>("ALL");
  const [bTiers, setBTiers] = useState<string[]>([]);
  const [bUserIds, setBUserIds] = useState<string[]>([]);
  const [bDealerSearch, setBDealerSearch] = useState("");
  const [bSending, setBSending] = useState(false);
  const [bResult, setBResult] = useState("");

  const dealerMap = useMemo(
    () => new Map(dealers.map((d) => [d.id, d])),
    [dealers]
  );

  const filterDealers = (qRaw: string) => {
    const q = normalizeVietnamese(qRaw.trim());
    if (!q) return dealers;
    return dealers.filter((d) =>
      normalizeVietnamese(`${d.shopName} ${d.fullName} ${d.phone} ${d.tierLabel}`).includes(q)
    );
  };

  const vFilteredDealers = useMemo(
    () => filterDealers(vDealerSearch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dealers, vDealerSearch]
  );

  const bFilteredDealers = useMemo(
    () => filterDealers(bDealerSearch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dealers, bDealerSearch]
  );

  const toggleItem = (list: string[], val: string) =>
    list.includes(val) ? list.filter((x) => x !== val) : [...list, val];

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setVMsg("");
    setVCreating(true);
    try {
      const res = await fetch("/api/admin/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: vForm.code,
          title: vForm.title,
          description: vForm.description,
          discountType: vForm.discountType,
          discountValue: parseInt(vForm.discountValue || "0", 10),
          minOrderValue: parseInt(vForm.minOrderValue || "0", 10),
          maxDiscount: vForm.maxDiscount
            ? parseInt(vForm.maxDiscount, 10)
            : null,
          usageLimit: vForm.usageLimit
            ? parseInt(vForm.usageLimit, 10)
            : null,
          perUserLimit: Math.max(0, parseInt(vForm.perUserLimit || "0", 10)),
          expiresAt: vForm.expiresAt,
          targetScope: vForm.targetScope,
          targetTiers: vForm.targetTiers,
          targetUserIds: vForm.targetUserIds,
          sendNotification: vForm.sendNotification,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVMsg(data.error || "Không thể tạo voucher");
        return;
      }
      setVouchers((prev) => [data.voucher, ...prev]);
      setVForm((p) => ({
        ...p,
        code: "",
        title: "",
        description: "",
        targetTiers: [],
        targetUserIds: [],
      }));
      const notified = data.notifiedCount || 0;
      setVMsg(
        notified > 0
          ? `Đã tạo mã ${data.voucher.code} và gửi thông báo ưu đãi tới ${notified} khách hàng!`
          : `Đã tạo mã voucher ${data.voucher.code} thành công!`
      );
    } finally {
      setVCreating(false);
    }
  };

  const handleToggleVoucher = async (v: AdminVoucherRow) => {
    const res = await fetch("/api/admin/vouchers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: v.id, isActive: !v.isActive }),
    });
    if (res.ok) {
      setVouchers((prev) =>
        prev.map((x) => (x.id === v.id ? { ...x, isActive: !v.isActive } : x))
      );
    }
  };

  const handleDeleteVoucher = async (id: string) => {
    if (!window.confirm("Xóa mã voucher này?")) return;
    const res = await fetch("/api/admin/vouchers", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setVouchers((prev) => prev.filter((x) => x.id !== id));
    }
  };

  const handleCopyZaloVoucher = (v: AdminVoucherRow) => {
    const discountStr =
      v.discountType === "FREESHIP"
        ? "Miễn phí vận chuyển"
        : v.discountType === "PERCENT"
          ? `giảm ${v.discountValue}%${v.maxDiscount ? ` (tối đa ${formatVnd(v.maxDiscount)})` : ""}`
          : `giảm ${formatVnd(v.discountValue)}`;
    const minStr =
      v.minOrderValue > 0 ? ` cho đơn từ ${formatVnd(v.minOrderValue)}` : "";
    const text = [
      `🎁 LYEPET WHOLESALE GỬI TẶNG ƯU ĐÃI RIÊNG`,
      `Mã Voucher: ${v.code}`,
      `Ưu đãi: ${v.title} (${discountStr}${minStr})`,
      `Hạn sử dụng: ${new Date(v.expiresAt).toLocaleDateString("vi-VN")}`,
      `Shop nhập mã ${v.code} khi lên đơn trên web LyePet WholeSale nhé!`,
    ].join("\n");
    navigator.clipboard?.writeText(text);
    setCopiedId(v.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBSending(true);
    setBResult("");
    try {
      const res = await fetch("/api/admin/notifications/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: bTitle,
          message: bMessage,
          type: "VOUCHER",
          linkUrl: bLink || "/",
          targetScope: bScope,
          targetTiers: bTiers,
          targetUserIds: bUserIds,
        }),
      });
      const data = await res.json();
      setBResult(data.message || data.error || "Đã gửi thông báo");
      if (res.ok) {
        setBTitle("");
        setBMessage("");
      }
    } finally {
      setBSending(false);
    }
  };

  const renderScopeBadge = (v: AdminVoucherRow) => {
    if (v.targetScope === "TIER") {
      const labels = (v.targetTiers || "")
        .split(",")
        .map((k) => LOYALTY_TIER_MAP[k.trim().toUpperCase() as LoyaltyTierKey]?.label || k)
        .filter(Boolean);
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
          <Crown className="h-2.5 w-2.5" />
          Hạng: {labels.join(", ") || "Đã chọn"}
        </span>
      );
    }
    if (v.targetScope === "SPECIFIC_USERS") {
      const ids = (v.targetUserIds || "").split(",").filter(Boolean);
      const names = ids
        .slice(0, 2)
        .map((id) => dealerMap.get(id)?.shopName || "Đại lý");
      const extra = ids.length > 2 ? ` +${ids.length - 2}` : "";
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-800">
          <UserCheck className="h-2.5 w-2.5" />
          Riêng ({ids.length} KH): {names.join(", ")}
          {extra}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
        <Users className="h-2.5 w-2.5" />
        Toàn bộ đại lý
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Voucher &amp; Ưu đãi Riêng cho Khách hàng
        </h1>
        <p className="text-xs text-slate-500">
          Tạo mã giảm giá chung, theo hạng thân thiết, hoặc gửi ưu đãi riêng cho từng khách hàng chỉ định ({activeDealerCount} đại lý hoạt động)
        </p>
      </div>

      {/* Vouchers: Create Targeted + List */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleCreateVoucher}
          className="space-y-3 rounded-2xl border border-teal-200 bg-white p-5 text-xs shadow-xs lg:col-span-5"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Ticket className="h-4 w-4 text-teal-700" />
            Tạo &amp; Gửi Mã Voucher Mới
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Mã Voucher (VD: VIP200K) *"
              value={vForm.code}
              onChange={(e) =>
                setVForm({ ...vForm, code: e.target.value.toUpperCase() })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold uppercase focus:border-teal-600 focus:outline-none"
            />
            <input
              type="date"
              required
              value={vForm.expiresAt}
              onChange={(e) => setVForm({ ...vForm, expiresAt: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>

          <input
            type="text"
            required
            placeholder="Tiêu đề ưu đãi (VD: Tri ân khách VIP giảm 200K) *"
            value={vForm.title}
            onChange={(e) => setVForm({ ...vForm, title: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />

          <input
            type="text"
            placeholder="Mô tả ngắn điều kiện áp dụng (tùy chọn)"
            value={vForm.description}
            onChange={(e) => setVForm({ ...vForm, description: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={vForm.discountType}
              onChange={(e) =>
                setVForm({
                  ...vForm,
                  discountType: e.target.value,
                  discountValue:
                    e.target.value === "FREESHIP"
                      ? "0"
                      : vForm.discountValue === "0"
                        ? "100000"
                        : vForm.discountValue,
                })
              }
              className={`rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold ${
                vForm.discountType === "FREESHIP" ? "col-span-2" : ""
              }`}
            >
              <option value="FIXED">Giảm tiền cố định (₫)</option>
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
              <option value="FREESHIP">Miễn phí vận chuyển (Freeship)</option>
            </select>
            {vForm.discountType !== "FREESHIP" && (
              <input
                type="number"
                required
                min={1}
                max={vForm.discountType === "PERCENT" ? 100 : undefined}
                placeholder={vForm.discountType === "PERCENT" ? "Số %" : "Số tiền giảm"}
                value={vForm.discountValue}
                onChange={(e) =>
                  setVForm({ ...vForm, discountValue: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold tabular-nums"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={0}
              placeholder={
                vForm.discountType === "FREESHIP"
                  ? "Giá trị đơn tối thiểu để Freeship (VND)"
                  : "Đơn tối thiểu (VND)"
              }
              value={vForm.minOrderValue}
              onChange={(e) =>
                setVForm({ ...vForm, minOrderValue: e.target.value })
              }
              className={`rounded-xl border border-slate-200 px-3 py-2 ${
                vForm.discountType !== "PERCENT" ? "col-span-2" : ""
              }`}
            />
            {vForm.discountType === "PERCENT" && (
              <input
                type="number"
                min={0}
                placeholder="Giảm tối đa (VND)"
                value={vForm.maxDiscount}
                onChange={(e) =>
                  setVForm({ ...vForm, maxDiscount: e.target.value })
                }
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={1}
              placeholder="Tổng lượt dùng (trống = ∞)"
              value={vForm.usageLimit}
              onChange={(e) =>
                setVForm({ ...vForm, usageLimit: e.target.value })
              }
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
            <input
              type="number"
              min={0}
              placeholder="Lượt/khách (1 = 1 lần, 0 = ∞)"
              value={vForm.perUserLimit}
              onChange={(e) =>
                setVForm({ ...vForm, perUserLimit: e.target.value })
              }
              className="rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>

          {/* Target Audience Selector */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="font-bold text-slate-800">
              Đối tượng nhận &amp; áp dụng mã:
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { key: "ALL" as const, label: "Tất cả đại lý" },
                { key: "TIER" as const, label: "Theo hạng KH" },
                { key: "SPECIFIC_USERS" as const, label: "Chỉ định KH" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() =>
                    setVForm((p) => ({ ...p, targetScope: opt.key }))
                  }
                  className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition-colors ${
                    vForm.targetScope === opt.key
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-teal-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {vForm.targetScope === "TIER" && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {LOYALTY_TIERS.map((tier) => {
                  const active = vForm.targetTiers.includes(tier.key);
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() =>
                        setVForm((p) => ({
                          ...p,
                          targetTiers: toggleItem(p.targetTiers, tier.key),
                        }))
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        active
                          ? "border-teal-700 bg-teal-700 text-white"
                          : tier.badgeClass
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {tier.label}
                    </button>
                  );
                })}
              </div>
            )}

            {vForm.targetScope === "SPECIFIC_USERS" && (
              <div className="space-y-2 pt-1">
                {vForm.targetUserIds.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {vForm.targetUserIds.map((id) => {
                      const d = dealerMap.get(id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          {d?.shopName || id}
                          <button
                            type="button"
                            onClick={() =>
                              setVForm((p) => ({
                                ...p,
                                targetUserIds: p.targetUserIds.filter(
                                  (x) => x !== id
                                ),
                              }))
                            }
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={vDealerSearch}
                    onChange={(e) => setVDealerSearch(e.target.value)}
                    placeholder="Tìm tên shop, SĐT đại lý để chọn..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-[11px]"
                  />
                </div>
                <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                  {vFilteredDealers.map((d) => {
                    const checked = vForm.targetUserIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-[11px] hover:bg-teal-50/50 ${
                          checked ? "bg-teal-50" : ""
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setVForm((p) => ({
                                ...p,
                                targetUserIds: toggleItem(p.targetUserIds, d.id),
                              }))
                            }
                            className="h-3.5 w-3.5 accent-teal-700"
                          />
                          <span className="truncate font-bold text-slate-900">
                            {d.shopName}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {d.phone}
                          </span>
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {d.tierLabel}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={vForm.sendNotification}
              onChange={(e) =>
                setVForm({ ...vForm, sendNotification: e.target.checked })
              }
              className="h-4 w-4 accent-teal-700"
            />
            Tự động gửi thông báo ưu đãi vào tài khoản khách hàng được chọn
          </label>

          {vMsg && (
            <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {vMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={vCreating}
            className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {vCreating
              ? "Đang tạo & gửi..."
              : vForm.targetScope === "ALL"
                ? "Tạo mã Voucher chung"
                : "Tạo & Gửi Voucher riêng"}
          </button>
        </form>

        {/* Active Vouchers List */}
        <div className="space-y-2.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Danh sách Voucher ({vouchers.length})
            </h2>
          </div>

          {vouchers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Chưa có mã voucher nào.
            </div>
          ) : (
            vouchers.map((v) => (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-teal-700 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                      {v.code}
                    </span>
                    <span className="font-bold text-slate-900">{v.title}</span>
                    {renderScopeBadge(v)}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {v.discountType === "FREESHIP" ? (
                      <strong className="text-emerald-700">
                        Miễn phí vận chuyển
                      </strong>
                    ) : (
                      <>
                        Giảm{" "}
                        <strong className="text-teal-700">
                          {v.discountType === "PERCENT"
                            ? `${v.discountValue}%${v.maxDiscount ? ` (tối đa ${formatVnd(v.maxDiscount)})` : ""}`
                            : formatVnd(v.discountValue)}
                        </strong>
                      </>
                    )}
                    {v.minOrderValue > 0
                      ? ` · Đơn từ ${formatVnd(v.minOrderValue)}`
                      : " · Không yêu cầu đơn tối thiểu"}{" "}
                    · Đã dùng{" "}
                    <strong className="text-slate-800">
                      {v.usedCount}
                      {v.usageLimit ? `/${v.usageLimit}` : ""}
                    </strong>
                    {v.perUserLimit > 0 ? ` (${v.perUserLimit} lượt/KH)` : " (∞ lượt/KH)"}
                    {" · "}HSD: {new Date(v.expiresAt).toLocaleDateString("vi-VN")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyZaloVoucher(v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
                  >
                    {copiedId === v.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Đã copy
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Zalo
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleVoucher(v)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                      v.isActive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-500"
                    }`}
                  >
                    {v.isActive ? "Đang bật" : "Đã tắt"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteVoucher(v.id)}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Xóa voucher"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Targeted Notification / Promotion Broadcast Box */}
      <form
        onSubmit={handleBroadcast}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Megaphone className="h-4 w-4 text-teal-700" />
            Gửi Thông báo Ưu đãi tới Toàn bộ / Nhóm hạng / Khách hàng chỉ định
          </div>
          <div className="flex gap-1.5">
            {[
              { key: "ALL" as const, label: `Tất cả (${activeDealerCount})` },
              { key: "TIER" as const, label: "Theo hạng" },
              { key: "SPECIFIC_USERS" as const, label: "Chỉ định KH" },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setBScope(opt.key)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  bScope === opt.key
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {bScope === "TIER" && (
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-3">
            {LOYALTY_TIERS.map((tier) => {
              const active = bTiers.includes(tier.key);
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={() => setBTiers((prev) => toggleItem(prev, tier.key))}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    active ? "border-teal-700 bg-teal-700 text-white" : tier.badgeClass
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {tier.label}
                </button>
              );
            })}
          </div>
        )}

        {bScope === "SPECIFIC_USERS" && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <input
              type="search"
              value={bDealerSearch}
              onChange={(e) => setBDealerSearch(e.target.value)}
              placeholder="Tìm tên shop, SĐT khách hàng cần gửi thông báo..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            <div className="grid max-h-36 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {bFilteredDealers.map((d) => {
                const checked = bUserIds.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      checked
                        ? "border-teal-600 bg-teal-50 font-bold text-teal-900"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setBUserIds((prev) => toggleItem(prev, d.id))
                      }
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    <span className="truncate">{d.shopName}</span>
                    <span className="ml-auto font-mono text-[10px] text-slate-400">
                      {d.phone}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Tiêu đề thông báo (VD: Ưu đãi riêng tháng 12 dành cho bạn!) *"
            value={bTitle}
            onChange={(e) => setBTitle(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Link đích (VD: / hoặc /checkout)"
            value={bLink}
            onChange={(e) => setBLink(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
        </div>
        <textarea
          rows={2}
          required
          placeholder="Nội dung ưu đãi / thông báo..."
          value={bMessage}
          onChange={(e) => setBMessage(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />

        {bResult && (
          <div className="rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
            {bResult}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={bSending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {bSending ? "Đang gửi..." : "Gửi thông báo ưu đãi"}
          </button>
        </div>
      </form>
    </div>
  );
}
