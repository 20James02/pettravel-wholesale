"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Search,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  CheckCircle2,
  ShoppingBag,
  AlertTriangle,
} from "lucide-react";
import { formatVnd, normalizeVietnamese } from "@/lib/text";

export interface VariantPickerItem {
  id: string;
  sku: string;
  productCode: string;
  productName: string;
  variantName: string;
  color: string;
  size: string;
  packUnit: string;
  wholesalePrice: number;
  stockQty: number;
  imageUrl: string;
}

interface DraftLineItem {
  variant: VariantPickerItem;
  quantity: number;
  unitPrice: number;
  note: string;
}

interface PhoneLookupResult {
  valid: boolean;
  normalizedPhone?: string;
  customer: {
    id: string;
    fullName: string;
    shopName: string;
    phone: string;
    zaloPhone: string;
    address: string;
    defaultShippingMethod: string;
    busCargoNote: string;
  } | null;
  unlinkedOrdersCount: number;
}

export function AdminCreateOrderClient({
  variants,
}: {
  variants: VariantPickerItem[];
}) {
  const router = useRouter();

  // Customer / Phone assignment state
  const [phone, setPhone] = useState("");
  const [lookup, setLookup] = useState<PhoneLookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [shippingName, setShippingName] = useState("");
  const [zaloPhone, setZaloPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingMethod, setShippingMethod] = useState<"DELIVERY" | "BUS_CARGO">(
    "DELIVERY"
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "COD" | "BANK_TRANSFER" | "DEPOSIT_300K"
  >("COD");
  const [paymentStatus, setPaymentStatus] = useState<
    "UNPAID" | "DEPOSIT_PAID" | "PAID"
  >("UNPAID");
  const [status, setStatus] = useState<
    "PENDING" | "CONFIRMED" | "PACKING" | "SHIPPED" | "COMPLETED"
  >("CONFIRMED");
  const [shippingFee, setShippingFee] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [note, setNote] = useState("");

  // Variant picker & cart lines
  const [skuSearch, setSkuSearch] = useState("");
  const [lines, setLines] = useState<DraftLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Debounced phone lookup
  useEffect(() => {
    const clean = phone.replace(/\D/g, "");
    if (clean.length < 9) {
      setLookup(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLookingUp(true);
      try {
        const res = await fetch(
          `/api/admin/orders/lookup-phone?phone=${encodeURIComponent(phone.trim())}`,
          { cache: "no-store", signal: controller.signal }
        );
        if (res.ok) {
          const json: PhoneLookupResult = await res.json();
          setLookup(json);
          if (json.customer) {
            setShippingName((prev) =>
              prev.trim() ? prev : json.customer!.shopName || json.customer!.fullName
            );
            setZaloPhone((prev) =>
              prev.trim() ? prev : json.customer!.zaloPhone || json.customer!.phone
            );
            setShippingAddress((prev) =>
              prev.trim() ? prev : json.customer!.address
            );
            if (json.customer.defaultShippingMethod === "BUS_CARGO") {
              setShippingMethod("BUS_CARGO");
            }
          } else if (json.normalizedPhone) {
            setZaloPhone((prev) => (prev.trim() ? prev : json.normalizedPhone!));
          }
        }
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) setLookingUp(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [phone]);

  // Fast client-side SKU search (capped at 25 results for 0ms lag across 3,100+ variants)
  const searchResults = useMemo(() => {
    const q = normalizeVietnamese(skuSearch.trim());
    if (!q) return variants.filter((v) => v.stockQty > 0).slice(0, 15);
    const matches: VariantPickerItem[] = [];
    for (const v of variants) {
      const hay = normalizeVietnamese(
        `${v.productCode} ${v.sku} ${v.productName} ${v.color} ${v.size}`
      );
      if (hay.includes(q)) {
        matches.push(v);
        if (matches.length >= 25) break;
      }
    }
    return matches;
  }, [variants, skuSearch]);

  const addVariantLine = (v: VariantPickerItem) => {
    if (v.stockQty <= 0) return;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.variant.id === v.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          quantity: Math.min(v.stockQty, copy[idx].quantity + 1),
        };
        return copy;
      }
      return [
        ...prev,
        {
          variant: v,
          quantity: 1,
          unitPrice: v.wholesalePrice,
          note: "",
        },
      ];
    });
  };

  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
    [lines]
  );
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
  const totalUnits = useMemo(
    () => lines.reduce((s, l) => s + l.quantity, 0),
    [lines]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!phone.trim()) {
      setError("Vui lòng nhập số điện thoại khách hàng.");
      return;
    }
    if (lines.length === 0) {
      setError("Vui lòng chọn ít nhất 1 sản phẩm cho đơn hàng.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          shippingName: shippingName.trim(),
          zaloPhone: zaloPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          shippingMethod,
          paymentMethod,
          paymentStatus,
          status,
          shippingFee,
          discountAmount,
          note: note.trim(),
          items: lines.map((l) => ({
            variantId: l.variant.id,
            quantity: l.quantity,
            customUnitPrice: l.unitPrice,
            note: l.note,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tạo đơn hàng");
        return;
      }
      router.push(`/admin/orders/${json.order.id}`);
    } catch {
      setError("Lỗi kết nối máy chủ khi tạo đơn hàng");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-teal-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách đơn hàng
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            Tạo đơn hàng hộ khách (Gán theo SĐT)
          </h1>
          <p className="text-xs text-slate-500">
            Hỗ trợ tạo đơn kể cả khi khách chưa có tài khoản — sau này khi tạo tài khoản với cùng SĐT, đơn sẽ tự động gắn vào khách hàng đó.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Customer Phone + Product Picker */}
        <div className="space-y-5 lg:col-span-8">
          {/* 1. Customer Phone Lookup */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Phone className="h-4 w-4 text-teal-700" />
              1. Thông tin khách hàng &amp; Số điện thoại gán đơn
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Số điện thoại khách hàng *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="VD: 0909123456"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Tên khách / Tên Shop
                </label>
                <input
                  type="text"
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  placeholder="Để trống sẽ tự đặt theo SĐT"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  SĐT Zalo nhận báo giá / Bill
                </label>
                <input
                  type="tel"
                  value={zaloPhone}
                  onChange={(e) => setZaloPhone(e.target.value)}
                  placeholder="Mặc định giống SĐT chính"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Hình thức giao hàng
                </label>
                <select
                  value={shippingMethod}
                  onChange={(e) =>
                    setShippingMethod(e.target.value as "DELIVERY" | "BUS_CARGO")
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="DELIVERY">Giao tận nơi / Ship nhanh</option>
                  <option value="BUS_CARGO">Gửi chành xe</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">
                  Địa chỉ giao hàng / Nhà xe
                </label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Nhập địa chỉ hoặc tên chành xe..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            {/* Live Phone Lookup Status Banner */}
            {lookingUp && (
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                Đang kiểm tra số điện thoại trong hệ thống đại lý...
              </div>
            )}
            {!lookingUp && lookup?.valid && lookup.customer && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                <UserCheck className="h-4 w-4 shrink-0" />
                <span>
                  Đã khớp tài khoản đại lý: <b>{lookup.customer.shopName}</b> (
                  {lookup.customer.fullName}) — đơn sẽ gắn trực tiếp vào tài khoản này.
                </span>
              </div>
            )}
            {!lookingUp && lookup?.valid && !lookup.customer && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div>
                    SĐT <span className="font-mono font-bold">{lookup.normalizedPhone}</span>{" "}
                    chưa có tài khoản — Đơn sẽ được lưu theo SĐT này và{" "}
                    <b>tự động gắn vào khách hàng</b> ngay khi Admin tạo tài khoản cho SĐT này sau này!
                  </div>
                  {lookup.unlinkedOrdersCount > 0 && (
                    <div className="mt-0.5 text-[11px] text-amber-700">
                      • Hiện đã có {lookup.unlinkedOrdersCount} đơn trước đó đang gắn chờ theo SĐT này.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Fast SKU Search & Picker */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ShoppingBag className="h-4 w-4 text-teal-700" />
              2. Tìm &amp; Thêm sản phẩm vào đơn ({variants.length} phân loại)
            </h2>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Gõ mã SP (S01, C001), SKU, tên mẫu, màu, size để chọn nhanh..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {searchResults.length === 0 ? (
                <div className="p-4 text-center text-slate-400">
                  Không tìm thấy phân loại nào khớp &ldquo;{skuSearch}&rdquo;
                </div>
              ) : (
                searchResults.map((v) => {
                  const outOfStock = v.stockQty <= 0;
                  return (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={v.imageUrl || "/brand-logo.png"}
                          alt={v.sku}
                          className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900">
                            <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
                              {v.sku}
                            </span>
                            {v.productName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {v.variantName} · Kho:{" "}
                            <b className={outOfStock ? "text-rose-600" : "text-emerald-700"}>
                              {v.stockQty}
                            </b>{" "}
                            · Giá sỉ: <b className="text-teal-700">{formatVnd(v.wholesalePrice)}</b>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addVariantLine(v)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400"
                      >
                        <Plus className="h-3.5 w-3.5" /> Thêm
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Selected Items Table */}
            {lines.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-xl border border-teal-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-teal-50/70 text-[10px] font-bold uppercase text-teal-900">
                    <tr>
                      <th className="px-3 py-2">Sản phẩm / SKU</th>
                      <th className="px-2 py-2 text-right">Đơn giá (VND)</th>
                      <th className="px-2 py-2 text-right">SL</th>
                      <th className="px-3 py-2 text-right">Thành tiền</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {lines.map((line, idx) => (
                      <tr key={line.variant.id}>
                        <td className="px-3 py-2">
                          <div className="font-mono text-[11px] font-bold text-teal-800">
                            {line.variant.sku}
                          </div>
                          <div className="max-w-[220px] truncate text-[11px] text-slate-600">
                            {line.variant.productName} ({line.variant.variantName})
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={1000}
                            step={1000}
                            value={line.unitPrice}
                            onChange={(e) => {
                              const val = Math.max(
                                1000,
                                parseInt(e.target.value || "0", 10)
                              );
                              setLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, unitPrice: val } : it
                                )
                              );
                            }}
                            className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={1}
                            max={line.variant.stockQty}
                            value={line.quantity}
                            onChange={(e) => {
                              const val = Math.min(
                                line.variant.stockQty,
                                Math.max(1, parseInt(e.target.value || "1", 10))
                              );
                              setLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, quantity: val } : it
                                )
                              );
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono font-bold"
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums text-slate-900">
                          {formatVnd(line.quantity * line.unitPrice)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Order Summary & Submit */}
        <aside className="lg:col-span-4">
          <div className="sticky top-[76px] space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
            <h2 className="text-sm font-bold text-slate-900">
              3. Trạng thái &amp; Thanh toán
            </h2>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Trạng thái đơn ban đầu
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as typeof status)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                >
                  <option value="CONFIRMED">Đã xác nhận</option>
                  <option value="PENDING">Chờ xác nhận</option>
                  <option value="PACKING">Đang đóng gói</option>
                  <option value="SHIPPED">Đang giao hàng</option>
                  <option value="COMPLETED">Hoàn thành</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Phương thức TT
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as typeof paymentMethod)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
                  >
                    <option value="COD">COD</option>
                    <option value="BANK_TRANSFER">Chuyển khoản</option>
                    <option value="DEPOSIT_300K">Đặt cọc</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Trạng thái TT
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as typeof paymentStatus)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
                  >
                    <option value="UNPAID">Chưa thanh toán</option>
                    <option value="DEPOSIT_PAID">Đã nhận cọc</option>
                    <option value="PAID">Đã TT 100%</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Phí vận chuyển (VND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={shippingFee}
                    onChange={(e) =>
                      setShippingFee(Math.max(0, parseInt(e.target.value || "0", 10)))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Chiết khấu / Giảm (VND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={discountAmount}
                    onChange={(e) =>
                      setDiscountAmount(
                        Math.max(0, parseInt(e.target.value || "0", 10))
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Ghi chú đơn hàng
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú màu sắc, đóng gói, nhà xe..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <div className="flex justify-between text-slate-600">
                <span>Tạm tính ({totalUnits} SP / {lines.length} SKU):</span>
                <span className="font-bold tabular-nums">{formatVnd(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Giảm giá:</span>
                  <span className="font-bold tabular-nums">
                    -{formatVnd(discountAmount)}
                  </span>
                </div>
              )}
              {shippingFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Phí vận chuyển:</span>
                  <span className="font-bold tabular-nums">
                    +{formatVnd(shippingFee)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-teal-800">
                <span>Tổng thanh toán:</span>
                <span className="tabular-nums">{formatVnd(totalAmount)}</span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Đang tạo đơn..." : "Tạo đơn hàng ngay"}
            </button>
          </div>
        </aside>
      </div>
    </form>
  );
}
