"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Package,
  ClipboardList,
  Users,
  Save,
  Check,
  UserPlus,
  ArrowRight,
  CreditCard,
  ExternalLink,
  Copy,
  KeyRound,
  Lock,
  Unlock,
  FileText,
} from "lucide-react";
import { formatDateTimeVN, formatVnd } from "@/lib/text";
import {
  NEXT_ORDER_ACTION,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";

interface AdminVariantRow {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  color: string;
  size: string;
  packUnit: string;
  moq: number;
  wholesalePrice: number;
  stockQty: number;
  stockStatus: string;
}

interface AdminOrderRow {
  id: string;
  orderCode: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string;
  shippingMethod?: string;
  shippingConfirmedByAdmin?: boolean;
  invoiceStatus?: string;
  trackingNote: string;
  shippingName: string;
  shippingPhone: string;
  zaloPhone: string;
  totalAmount: number;
  depositAmount: number;
  createdAt: string;
  shopName: string;
  itemCount: number;
}

interface AdminCustomerRow {
  id: string;
  email: string;
  fullName: string;
  shopName: string;
  phone: string;
  address: string;
  businessName?: string;
  taxCode?: string;
  status?: string;
  mustChangePassword?: boolean;
  orderCount: number;
}

interface AdminDashboardProps {
  categories: Array<{ id: string; name: string }>;
  initialVariants: AdminVariantRow[];
  initialOrders: AdminOrderRow[];
  initialCustomers: AdminCustomerRow[];
}

export function AdminDashboard({
  categories,
  initialVariants,
  initialOrders,
  initialCustomers,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<"inventory" | "orders" | "customers">(
    "inventory"
  );

  // Inventory inline edits + 1-language product creator
  const [variants, setVariants] = useState(initialVariants);
  const [variantSearch, setVariantSearch] = useState("");
  const [variantLimit, setVariantLimit] = useState(50);
  const [savedVariantId, setSavedVariantId] = useState<string | null>(null);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [createProductMsg, setCreateProductMsg] = useState("");
  const [newProd, setNewProd] = useState({
    code: "",
    name: "",
    categoryId: categories[0]?.id || "",
    description: "",
    dimensions: "",
    colorsRaw: "Xanh lá, Hồng, Xám",
    sizesRaw: "Size M, Size L",
    wholesalePrice: "120000",
    stockQty: "30",
  });

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProduct(true);
    setCreateProductMsg("");
    try {
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newProd,
          wholesalePrice: parseInt(newProd.wholesalePrice || "0", 10),
          stockQty: parseInt(newProd.stockQty || "0", 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateProductMsg(data.error || "Không thể tạo sản phẩm");
        return;
      }
      if (data.variants?.length) {
        setVariants((prev) => [...data.variants, ...prev]);
      }
      setCreateProductMsg(
        `Đã tạo ${data.variants?.length || 1} phân loại & tự động biên dịch sang 7 ngôn ngữ Đông Nam Á!`
      );
      setNewProd((p) => ({ ...p, code: "", name: "", description: "" }));
    } finally {
      setCreatingProduct(false);
    }
  };

  const filteredVariants = variants.filter((v) => {
    const q = variantSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.sku.toLowerCase().includes(q) ||
      v.productName.toLowerCase().includes(q) ||
      v.color.toLowerCase().includes(q) ||
      v.size.toLowerCase().includes(q)
    );
  });

  // Orders
  const [orders, setOrders] = useState(initialOrders);
  const [onlyInvoiceRequested, setOnlyInvoiceRequested] = useState(false);

  // Customers
  const [customers, setCustomers] = useState(initialCustomers);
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
  const [customerMsg, setCustomerMsg] = useState("");
  const [createdCredentials, setCreatedCredentials] = useState<{
    shopName: string;
    phone: string;
    tempPassword: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const handleSaveVariant = async (row: AdminVariantRow) => {
    const res = await fetch(`/api/admin/variants/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        wholesalePrice: row.wholesalePrice,
        stockQty: row.stockQty,
        moq: row.moq,
      }),
    });
    if (res.ok) {
      setSavedVariantId(row.id);
      setTimeout(() => setSavedVariantId(null), 1200);
    }
  };

  const handleUpdateOrder = async (
    orderId: string,
    payload: {
      status?: string;
      paymentStatus?: string;
      trackingNote?: string;
    }
  ) => {
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...payload } : o))
      );
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerMsg("");
    setCreatedCredentials(null);
    const res = await fetch("/api/admin/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newCustomer,
        mustChangePassword: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCustomerMsg(data.error || "Không thể tạo đại lý");
      return;
    }
    setCustomers((prev) => [
      {
        ...data.customer,
        email: data.customer.email || "",
        orderCount: 0,
      },
      ...prev,
    ]);
    setCreatedCredentials({
      shopName: data.customer.shopName,
      phone: data.customer.phone,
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
    setCustomerMsg(
      "Đã tạo tài khoản đại lý thành công! Copy thông tin bên dưới gửi qua Zalo cho khách."
    );
  };

  const handleCustomerAction = async (
    customerId: string,
    action: "SUSPEND" | "ACTIVATE" | "RESET_PASSWORD",
    shopName: string,
    phone: string
  ) => {
    setCustomerMsg("");
    const res = await fetch(`/api/admin/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCustomerMsg(data.error || "Không thể thao tác với tài khoản");
      return;
    }
    if (action === "SUSPEND" || action === "ACTIVATE") {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customerId
            ? { ...c, status: action === "SUSPEND" ? "SUSPENDED" : "ACTIVE" }
            : c
        )
      );
      setCustomerMsg(
        action === "SUSPEND"
          ? `Đã tạm khóa tài khoản ${shopName} và thu hồi phiên đăng nhập.`
          : `Đã mở khóa tài khoản ${shopName}.`
      );
    } else if (action === "RESET_PASSWORD" && data.tempPassword) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customerId ? { ...c, mustChangePassword: true } : c
        )
      );
      setCreatedCredentials({
        shopName,
        phone,
        tempPassword: data.tempPassword,
      });
      setCustomerMsg(`Đã cấp lại mật khẩu tạm cho ${shopName}.`);
    }
  };

  const copyCredentialsForZalo = () => {
    if (!createdCredentials) return;
    const text = `Chào ${createdCredentials.shopName}, LyePet WholeSale đã tạo tài khoản sỉ cho bạn:\n- SĐT đăng nhập: ${createdCredentials.phone}\n- Mật khẩu tạm: ${createdCredentials.tempPassword}\n(Vui lòng đăng nhập và đổi mật khẩu mới ở lần đầu tiên để xem giá sỉ và đặt hàng)`;
    navigator.clipboard?.writeText(text);
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 1800);
  };

  const invoiceRequestedCount = orders.filter(
    (o) => o.invoiceStatus === "REQUESTED"
  ).length;
  const displayedOrders = onlyInvoiceRequested
    ? orders.filter((o) => o.invoiceStatus === "REQUESTED")
    : orders;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Quản trị Kho Sỉ LyePet WholeSale
          </h1>
          <p className="text-xs text-slate-500">
            Cập nhật nhanh giá sỉ/tồn kho, xử lý đơn hàng và cấp tài khoản đại
            lý
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-200 bg-white p-1">
          {[
            { id: "inventory", label: `Kho & Giá (${variants.length})`, icon: Package },
            { id: "orders", label: `Đơn hàng (${orders.length})`, icon: ClipboardList },
            { id: "customers", label: `Đại lý (${customers.length})`, icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setTab(t.id as "inventory" | "orders" | "customers")
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  tab === t.id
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

      {/* Tab 1: Inventory Inline Edit */}
      {tab === "inventory" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <input
              type="search"
              value={variantSearch}
              onChange={(e) => {
                setVariantSearch(e.target.value);
                setVariantLimit(50);
              }}
              placeholder="Tìm nhanh theo mã SKU, tên sản phẩm, màu sắc hoặc kích thước..."
              className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                {Math.min(variantLimit, filteredVariants.length)} /{" "}
                {filteredVariants.length} phân loại
              </span>
              <button
                type="button"
                onClick={() => setShowAddProduct((s) => !s)}
                className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                {showAddProduct
                  ? "Đóng form"
                  : "+ Thêm SP (Tự dịch 7 ngôn ngữ)"}
              </button>
            </div>
          </div>

          {showAddProduct && (
            <form
              onSubmit={handleCreateProduct}
              className="rounded-2xl border border-teal-200 bg-white p-5 shadow-xs space-y-3"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Thêm sản phẩm mới bằng 1 ngôn ngữ — Hệ thống tự động dịch 7
                  ngôn ngữ Đông Nam Á
                </h2>
                <p className="text-xs text-slate-500">
                  Admin chỉ cần nhập Tiếng Việt (hoặc bất kỳ ngôn ngữ nào); hệ
                  thống tự tạo tổ hợp Màu × Size và biên dịch sang EN, TH, ID,
                  MY, KH, LA.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Mã SP (vd: S27)"
                  value={newProd.code}
                  onChange={(e) =>
                    setNewProd({ ...newProd, code: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs uppercase"
                />
                <input
                  type="text"
                  required
                  placeholder="Tên sản phẩm *"
                  value={newProd.name}
                  onChange={(e) =>
                    setNewProd({ ...newProd, name: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-2"
                />
                <select
                  value={newProd.categoryId}
                  onChange={(e) =>
                    setNewProd({ ...newProd, categoryId: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Màu sắc (cách nhau dấu phẩy)"
                  value={newProd.colorsRaw}
                  onChange={(e) =>
                    setNewProd({ ...newProd, colorsRaw: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="Kích thước/Size (cách nhau dấu phẩy)"
                  value={newProd.sizesRaw}
                  onChange={(e) =>
                    setNewProd({ ...newProd, sizesRaw: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="Thông số kích thước (vd: 42x25x30cm)"
                  value={newProd.dimensions}
                  onChange={(e) =>
                    setNewProd({ ...newProd, dimensions: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  placeholder="Giá sỉ (VND)"
                  value={newProd.wholesalePrice}
                  onChange={(e) =>
                    setNewProd({ ...newProd, wholesalePrice: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="number"
                  required
                  min={0}
                  placeholder="Tồn kho mỗi phân loại"
                  value={newProd.stockQty}
                  onChange={(e) =>
                    setNewProd({ ...newProd, stockQty: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <textarea
                  rows={2}
                  placeholder="Mô tả chi tiết sản phẩm..."
                  value={newProd.description}
                  onChange={(e) =>
                    setNewProd({ ...newProd, description: e.target.value })
                  }
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-3"
                />
              </div>
              {createProductMsg && (
                <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                  {createProductMsg}
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingProduct}
                  className="rounded-xl bg-teal-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {creatingProduct
                    ? "Đang tạo & biên dịch 7 ngôn ngữ..."
                    : "Lưu sản phẩm & Tự biên dịch"}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">SKU & Sản phẩm</th>
                    <th className="px-3 py-3">Màu sắc</th>
                    <th className="px-3 py-3">Kích thước</th>
                    <th className="px-3 py-3 text-right">Giá sỉ (VND)</th>
                    <th className="px-3 py-3 text-right">Tồn kho riêng</th>
                    <th className="px-4 py-3 text-right">Lưu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVariants.slice(0, variantLimit).map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                          {v.sku}
                        </span>
                        <div className="mt-0.5 max-w-xs truncate font-semibold text-slate-900">
                          {v.productName}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                          {v.color || "Mặc định"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 font-medium">
                        {v.size || v.variantName}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          min={1000}
                          step={1000}
                          value={v.wholesalePrice}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((item) =>
                                item.id === v.id
                                  ? {
                                      ...item,
                                      wholesalePrice: parseInt(
                                        e.target.value || "0",
                                        10
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right font-bold tabular-nums text-teal-700 focus:border-teal-600 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          value={v.stockQty}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((item) =>
                                item.id === v.id
                                  ? {
                                      ...item,
                                      stockQty: parseInt(
                                        e.target.value || "0",
                                        10
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSaveVariant(v)}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white ${
                            savedVariantId === v.id
                              ? "bg-emerald-600"
                              : "bg-slate-900 hover:bg-teal-700"
                          }`}
                        >
                          {savedVariantId === v.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Đã lưu
                            </>
                          ) : (
                            <>
                              <Save className="h-3.5 w-3.5" /> Lưu
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {variantLimit < filteredVariants.length && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVariantLimit((n) => n + 50)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
              >
                Xem thêm 50 phân loại ({variantLimit}/{filteredVariants.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Orders */}
      {tab === "orders" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
            <span className="font-semibold text-slate-600">
              Hiển thị {displayedOrders.length} / {orders.length} đơn hàng
            </span>
            <button
              type="button"
              onClick={() => setOnlyInvoiceRequested((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-bold transition-colors ${
                onlyInvoiceRequested
                  ? "border-amber-500 bg-amber-100 text-amber-900"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-amber-50"
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-amber-600" />
              Đơn yêu cầu xuất HĐĐT ({invoiceRequestedCount})
            </button>
          </div>

          {displayedOrders.map((o) => {
            const st =
              ORDER_STATUS_META[o.status as OrderStatus] ||
              ORDER_STATUS_META.PENDING;
            const pm =
              PAYMENT_STATUS_META[o.paymentStatus as PaymentStatus] ||
              PAYMENT_STATUS_META.UNPAID;
            const nextAction = NEXT_ORDER_ACTION[o.status as OrderStatus];
            const confirmPayTarget =
              o.paymentMethod === "BANK_TRANSFER" ? "PAID" : "DEPOSIT_PAID";

            return (
              <div
                key={o.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/orders/${o.id}`}
                        className="inline-flex items-center gap-1 font-mono text-sm font-bold text-teal-800 hover:underline"
                      >
                        {o.orderCode}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${pm.badgeClass}`}
                      >
                        {pm.label}
                      </span>
                      {o.invoiceStatus === "REQUESTED" && (
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                        >
                          <FileText className="h-3 w-3" />
                          Yêu cầu HĐĐT
                        </Link>
                      )}
                      {o.invoiceStatus === "ISSUED" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <FileText className="h-3 w-3" />
                          Đã xuất HĐ PDF
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      <strong className="text-slate-900">{o.shopName}</strong> ·{" "}
                      {o.shippingName} ({o.shippingPhone}) · {o.itemCount} SKU ·{" "}
                      {formatDateTimeVN(o.createdAt)}
                    </div>
                    {o.paymentReference && (
                      <div className="mt-1 text-[11px] font-medium text-amber-800">
                        Khách báo mã GD: {o.paymentReference}
                      </div>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums text-teal-700">
                      {formatVnd(o.totalAmount)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {o.paymentMethod === "BANK_TRANSFER"
                        ? "CK 100%"
                        : `Cọc ${formatVnd(o.depositAmount)} + COD`}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                  <div className="flex flex-1 items-center gap-2 min-w-[220px]">
                    <input
                      type="text"
                      value={o.trackingNote}
                      onChange={(e) =>
                        setOrders((prev) =>
                          prev.map((item) =>
                            item.id === o.id
                              ? { ...item, trackingNote: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder="Nhập mã vận đơn / tên nhà xe..."
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateOrder(o.id, {
                          trackingNote: o.trackingNote,
                        })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Lưu vận đơn
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`https://zalo.me/${(o.zaloPhone || o.shippingPhone).replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                    >
                      Zalo khách
                    </a>
                    <Link
                      href={`/admin/orders/${o.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
                    >
                      Chỉnh sửa đơn
                    </Link>
                    {o.status !== "CANCELLED" &&
                      o.paymentStatus !== "PAID" &&
                      o.paymentStatus !== "DEPOSIT_PAID" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateOrder(o.id, {
                              paymentStatus: confirmPayTarget,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {confirmPayTarget === "PAID"
                            ? "Xác nhận đã thu 100%"
                            : "Xác nhận đã nhận cọc 300k"}
                        </button>
                      )}

                    {nextAction && (
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateOrder(o.id, {
                            status: nextAction.nextStatus,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        {nextAction.buttonLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <select
                      value={o.status}
                      onChange={(e) =>
                        handleUpdateOrder(o.id, { status: e.target.value })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="PENDING">Chờ xác nhận</option>
                      <option value="CONFIRMED">Đã xác nhận</option>
                      <option value="PACKING">Đang đóng gói</option>
                      <option value="SHIPPED">Đang giao hàng</option>
                      <option value="COMPLETED">Hoàn thành</option>
                      <option value="CANCELLED">Hủy đơn</option>
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Customers */}
      {tab === "customers" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
              <UserPlus className="h-4 w-4 text-teal-700" />
              Cấp tài khoản đại lý mới (Đăng nhập bằng SĐT)
            </h2>
            <p className="mb-3 text-[11px] text-slate-500">
              Tài khoản mới tự động bật yêu cầu đổi mật khẩu ở lần đăng nhập đầu
              tiên.
            </p>

            {createdCredentials && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2 font-bold text-emerald-900">
                  <span>Thông tin gửi Zalo cho {createdCredentials.shopName}</span>
                  <button
                    type="button"
                    onClick={copyCredentialsForZalo}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                  >
                    {copiedCreds ? (
                      <>
                        <Check className="h-3 w-3" />
                        Đã copy
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy gửi Zalo
                      </>
                    )}
                  </button>
                </div>
                <div className="mt-2 space-y-0.5 font-mono text-[11px] text-emerald-900">
                  <div>SĐT: {createdCredentials.phone}</div>
                  <div>Mật khẩu tạm: {createdCredentials.tempPassword}</div>
                </div>
              </div>
            )}

            <form onSubmit={handleCreateCustomer} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Tên cửa hàng / Phòng khám *"
                value={newCustomer.shopName}
                onChange={(e) =>
                  setNewCustomer({ ...newCustomer, shopName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Họ tên chủ shop *"
                value={newCustomer.fullName}
                onChange={(e) =>
                  setNewCustomer({ ...newCustomer, fullName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  required
                  placeholder="SĐT đăng nhập *"
                  value={newCustomer.phone}
                  onChange={(e) =>
                    setNewCustomer({ ...newCustomer, phone: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="MK tạm (để trống = tự sinh)"
                  value={newCustomer.password}
                  onChange={(e) =>
                    setNewCustomer({ ...newCustomer, password: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              <input
                type="email"
                placeholder="Email (tùy chọn)"
                value={newCustomer.email}
                onChange={(e) =>
                  setNewCustomer({ ...newCustomer, email: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Địa chỉ giao hàng mặc định *"
                value={newCustomer.address}
                onChange={(e) =>
                  setNewCustomer({ ...newCustomer, address: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-2.5">
                <input
                  type="text"
                  placeholder="Tên Hộ KD / Công ty (tùy chọn)"
                  value={newCustomer.businessName}
                  onChange={(e) =>
                    setNewCustomer({
                      ...newCustomer,
                      businessName: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="Mã số thuế (tùy chọn)"
                  value={newCustomer.taxCode}
                  onChange={(e) =>
                    setNewCustomer({ ...newCustomer, taxCode: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              {customerMsg && (
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800">
                  {customerMsg}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
              >
                Tạo tài khoản đại lý & Sinh mật khẩu tạm
              </button>
            </form>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="divide-y divide-slate-100">
              {customers.map((c) => {
                const isSuspended = c.status === "SUSPENDED";
                return (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {c.shopName}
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
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        {c.fullName} ·{" "}
                        <strong className="font-mono text-slate-800">
                          {c.phone}
                        </strong>
                        {c.email ? ` · ${c.email}` : ""}
                      </div>
                      {(c.businessName || c.taxCode) && (
                        <div className="mt-0.5 text-[11px] text-teal-700">
                          {c.businessName}
                          {c.taxCode ? ` · MST: ${c.taxCode}` : ""}
                        </div>
                      )}
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {c.address}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                        {c.orderCount} đơn
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCustomerAction(
                            c.id,
                            "RESET_PASSWORD",
                            c.shopName,
                            c.phone
                          )
                        }
                        title="Cấp lại mật khẩu tạm"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800"
                      >
                        <KeyRound className="h-3 w-3" />
                        Cấp lại MK
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCustomerAction(
                            c.id,
                            isSuspended ? "ACTIVATE" : "SUSPEND",
                            c.shopName,
                            c.phone
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          isSuspended
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        }`}
                      >
                        {isSuspended ? (
                          <>
                            <Unlock className="h-3 w-3" />
                            Mở khóa
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" />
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
        </div>
      )}
    </div>
  );
}
