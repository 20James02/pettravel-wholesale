"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  User,
  ClipboardList,
  Bell,
  Ticket,
  Camera,
  Save,
  Check,
  Copy,
  ArrowRight,
  RotateCcw,
  Truck,
  Building2,
  CheckCheck,
  Sparkles,
  LogOut,
  Shield,
  FileText,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { AccountSecurityTab } from "@/components/AccountSecurityTab";
import { formatDateTimeVN, formatDateVN, formatVnd } from "@/lib/text";
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/order-workflow";
import { useCartStore } from "@/store/cart-store";
import { useI18n } from "@/components/I18nProvider";

export interface AccountOrderSummary {
  id: string;
  orderCode: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  itemCount: number;
  createdAt: string;
}

export interface AccountNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  linkUrl: string;
  isRead: boolean;
  createdAt: string;
}

export interface AccountVoucher {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number | null;
  expiresAt: string;
}

export interface AccountLoyaltyTier {
  key: string;
  label: string;
  discountPercent: number;
  perkSummary: string;
  badgeClass: string;
  nextTierLabel: string | null;
  nextTierMinSpent: number | null;
}

interface AccountDashboardProps {
  initialUser: SessionUser;
  loyaltyTier?: AccountLoyaltyTier;
  stats: {
    orderCount: number;
    totalSpent: number;
    unreadNotifications: number;
  };
  initialOrders: AccountOrderSummary[];
  initialNotifications: AccountNotification[];
  vouchers: AccountVoucher[];
}

type AccountTab = "profile" | "orders" | "notifications" | "vouchers" | "security";

export function AccountDashboard({
  initialUser,
  loyaltyTier,
  stats,
  initialOrders,
  initialNotifications,
  vouchers,
}: AccountDashboardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict } = useI18n();
  const { addManyItems, openCart } = useCartStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tabFromUrl = searchParams.get("tab") as AccountTab | null;
  const [activeTab, setActiveTab] = useState<AccountTab>(
    tabFromUrl &&
      ["profile", "orders", "notifications", "vouchers", "security"].includes(
        tabFromUrl
      )
      ? tabFromUrl
      : "profile"
  );

  // Profile form state
  const [fullName, setFullName] = useState(initialUser.fullName);
  const [shopName, setShopName] = useState(initialUser.shopName);
  const [phone, setPhone] = useState(initialUser.phone);
  const [zaloPhone, setZaloPhone] = useState(
    initialUser.zaloPhone || initialUser.phone
  );
  const [address, setAddress] = useState(initialUser.address);
  const [avatarUrl, setAvatarUrl] = useState(initialUser.avatarUrl);
  const [defaultShippingMethod, setDefaultShippingMethod] = useState<
    "DELIVERY" | "BUS_CARGO"
  >(
    initialUser.defaultShippingMethod === "BUS_CARGO" ? "BUS_CARGO" : "DELIVERY"
  );
  const [busCargoNote, setBusCargoNote] = useState(initialUser.busCargoNote);
  const [businessType, setBusinessType] = useState<
    "HOUSEHOLD" | "COMPANY" | "INDIVIDUAL"
  >(
    initialUser.businessType === "COMPANY"
      ? "COMPANY"
      : initialUser.businessType === "INDIVIDUAL"
        ? "INDIVIDUAL"
        : "HOUSEHOLD"
  );
  const [businessName, setBusinessName] = useState(
    initialUser.businessName || ""
  );
  const [taxCode, setTaxCode] = useState(initialUser.taxCode || "");
  const [taxAddress, setTaxAddress] = useState(initialUser.taxAddress || "");
  const [invoiceEmail, setInvoiceEmail] = useState(
    initialUser.invoiceEmail || initialUser.email || ""
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileError, setProfileError] = useState("");

  // Notifications state
  const [notifications, setNotifications] = useState(initialNotifications);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  // Vouchers copy feedback
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [reorderNotice, setReorderNotice] = useState("");

  // Compress uploaded avatar client-side to 256x256 JPEG/WebP
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setProfileError("Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Center-crop square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const compressed = canvas.toDataURL("image/webp", 0.82);
        setAvatarUrl(compressed);
        setProfileError("");
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg("");
    setProfileError("");

    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          shopName,
          phone,
          zaloPhone,
          address,
          avatarUrl,
          defaultShippingMethod,
          busCargoNote,
          businessType,
          businessName,
          taxCode,
          taxAddress,
          invoiceEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || "Không thể lưu thông tin hồ sơ");
        return;
      }
      setProfileMsg("Đã lưu thông tin tài khoản thành công!");
      router.refresh();
    } catch {
      setProfileError("Lỗi kết nối máy chủ");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  };

  const handleMarkOneRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
  };

  const handleCopyVoucher = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleReorder = async (orderId: string) => {
    setReorderingId(orderId);
    setReorderNotice("");
    try {
      const res = await fetch(`/api/orders/${orderId}/reorder`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReorderNotice(data.error || "Không thể đặt lại đơn hàng");
        return;
      }
      if (data.items?.length > 0) {
        addManyItems(
          data.items.map(
            (i: {
              variantId: string;
              productId: string;
              productName: string;
              variantName: string;
              sku: string;
              imageUrl: string;
              packUnit: string;
              packSize: number;
              moq: number;
              basePrice: number;
              tierPrices: Array<{ minQty: number; price: number }>;
              stockQty: number;
              quantity: number;
            }) => ({
              item: {
                variantId: i.variantId,
                productId: i.productId,
                productName: i.productName,
                variantName: i.variantName,
                sku: i.sku,
                imageUrl: i.imageUrl,
                packUnit: i.packUnit,
                packSize: i.packSize,
                moq: i.moq,
                basePrice: i.basePrice,
                tierPrices: i.tierPrices,
                stockQty: i.stockQty,
              },
              qty: i.quantity,
            })
          )
        );
        if (data.skipped?.length > 0) {
          setReorderNotice(
            `Đã thêm ${data.items.length} mẫu vào giỏ (bỏ qua ${data.skipped.length} mẫu tạm hết hàng).`
          );
        }
        openCart();
      } else {
        setReorderNotice("Các sản phẩm trong đơn này hiện đang tạm hết hàng.");
      }
    } catch {
      setReorderNotice("Lỗi kết nối máy chủ khi đặt lại đơn hàng.");
    } finally {
      setReorderingId(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    useCartStore.getState().clearCart();
    router.push("/");
    router.refresh();
  };

  const initials = (fullName || shopName || "LP")
    .split(" ")
    .slice(-2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();

  const tabs: Array<{
    id: AccountTab;
    label: string;
    icon: typeof User;
    badge?: number;
  }> = [
    { id: "profile", label: dict.account.tabProfile, icon: User },
    {
      id: "orders",
      label: dict.account.tabOrders,
      icon: ClipboardList,
      badge: initialOrders.length,
    },
    {
      id: "notifications",
      label: dict.account.tabNotifications,
      icon: Bell,
      badge: unreadCount,
    },
    {
      id: "vouchers",
      label: dict.account.tabVouchers,
      icon: Ticket,
      badge: vouchers.length,
    },
    {
      id: "security",
      label: "Bảo mật & Mật khẩu",
      icon: Shield,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Profile Summary Hero */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-4">
          <div className="relative">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-16 w-16 rounded-2xl border-2 border-teal-100 object-cover sm:h-20 sm:w-20"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-700 text-xl font-bold text-white sm:h-20 sm:w-20">
                {initials}
              </div>
            )}
            <button
              type="button"
              aria-label="Đổi ảnh đại diện"
              onClick={() => {
                setActiveTab("profile");
                fileInputRef.current?.click();
              }}
              className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white shadow-sm hover:bg-teal-700"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                {shopName}
              </h1>
              {loyaltyTier ? (
                <>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${loyaltyTier.badgeClass}`}
                  >
                    {loyaltyTier.label}
                  </span>
                  {loyaltyTier.discountPercent > 0 && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      -{loyaltyTier.discountPercent}% tự động
                    </span>
                  )}
                </>
              ) : (
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                  {stats.orderCount === 0
                    ? "Đại lý mới"
                    : "Đại lý thân thiết"}
                </span>
              )}
            </div>
            {loyaltyTier?.perkSummary && (
              <p className="mt-0.5 text-[11px] font-medium text-teal-700">
                {loyaltyTier.perkSummary}
                {loyaltyTier.nextTierLabel &&
                  loyaltyTier.nextTierMinSpent &&
                  stats.totalSpent < loyaltyTier.nextTierMinSpent && (
                    <span className="ml-1.5 text-slate-500">
                      · Cần thêm{" "}
                      <strong className="tabular-nums text-slate-700">
                        {formatVnd(loyaltyTier.nextTierMinSpent - stats.totalSpent)}
                      </strong>{" "}
                      lên {loyaltyTier.nextTierLabel}
                    </span>
                  )}
              </p>
            )}
            <p className="mt-0.5 text-xs text-slate-600">
              {fullName} · {initialUser.email} · Zalo:{" "}
              <strong>{zaloPhone || phone}</strong>
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <span className="text-slate-600">
                Đã đặt:{" "}
                <strong className="tabular-nums text-slate-900">
                  {stats.orderCount} đơn
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-600">
                Tổng doanh số nhập:{" "}
                <strong className="tabular-nums text-teal-700">
                  {formatVnd(stats.totalSpent)}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất
        </button>
      </div>

      {/* Mobile Horizontal Tabs (< lg) */}
      <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 lg:hidden">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                active
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : t.id === "notifications"
                      ? "bg-rose-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Desktop Left Navigation Sidebar */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-20 space-y-1 rounded-2xl border border-slate-200 bg-white p-2.5">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-xs font-bold transition-colors ${
                    active
                      ? "bg-teal-50 text-teal-800"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </span>
                  {t.badge !== undefined && t.badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        t.id === "notifications"
                          ? "bg-rose-600 text-white"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content Area */}
        <section className="lg:col-span-9">
          {/* ================= TAB 1: PROFILE & ADDRESS ================= */}
          {activeTab === "profile" && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="mb-5 border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  Thông tin tài khoản & Giao nhận mặc định
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Thông tin này sẽ được tự động điền sẵn mỗi khi bạn lên đơn đặt
                  hàng nhanh.
                </p>
              </div>

              {/* Hidden file input for Avatar */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />

              <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar preview"
                    className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-teal-700 text-base font-bold text-white">
                    {initials}
                  </div>
                )}
                <div className="flex-1">
                  <div className="text-xs font-bold text-slate-900">
                    Ảnh đại diện cửa hàng / chủ shop
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Hỗ trợ JPG, PNG, WebP (tự động nén gọn 256×256px).
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:border-teal-600 hover:text-teal-700"
                  >
                    Tải ảnh mới
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl("")}
                      className="min-h-[38px] rounded-xl px-2.5 text-xs font-semibold text-slate-500 hover:text-rose-600"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Họ và tên *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tên cửa hàng / Phòng khám / Đại lý *
                  </label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Số điện thoại nhận hàng *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Số Zalo liên hệ chốt đơn
                  </label>
                  <input
                    type="tel"
                    value={zaloPhone}
                    onChange={(e) => setZaloPhone(e.target.value)}
                    placeholder="Số Zalo Admin LyePet WholeSale nhắn chốt đơn"
                    className="min-h-[42px] w-full rounded-xl border border-teal-200 bg-teal-50/20 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none sm:text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Địa chỉ giao hàng mặc định *
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Hình thức nhận hàng mặc định
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDefaultShippingMethod("DELIVERY")}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold ${
                        defaultShippingMethod === "DELIVERY"
                          ? "border-teal-700 bg-teal-50 text-teal-900"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Truck className="h-4 w-4 text-teal-700" />
                      Giao tận nơi
                    </button>
                    <button
                      type="button"
                      onClick={() => setDefaultShippingMethod("BUS_CARGO")}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold ${
                        defaultShippingMethod === "BUS_CARGO"
                          ? "border-teal-700 bg-teal-50 text-teal-900"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Building2 className="h-4 w-4 text-teal-700" />
                      Gửi chành xe tỉnh
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thông tin chành xe / Ghi chú giao nhận quen thuộc
                  </label>
                  <input
                    type="text"
                    value={busCargoNote}
                    onChange={(e) => setBusCargoNote(e.target.value)}
                    placeholder="Ví dụ: Chành xe Phương Trang Lê Hồng Phong, gửi về Cần Thơ..."
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-base text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              {/* Business / E-Invoice Section */}
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="mb-3 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-teal-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Thông tin Hộ kinh doanh & Xuất Hóa đơn điện tử (VAT)
                  </h3>
                </div>
                <p className="mb-4 text-xs text-slate-500">
                  Điền sẵn thông tin này để yêu cầu xuất Hóa đơn điện tử (PDF)
                  nhanh chỉ với 1 bấm sau khi đặt hàng.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Loại hình kinh doanh
                    </label>
                    <select
                      value={businessType}
                      onChange={(e) =>
                        setBusinessType(
                          e.target.value as
                            | "HOUSEHOLD"
                            | "COMPANY"
                            | "INDIVIDUAL"
                        )
                      }
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="HOUSEHOLD">Hộ kinh doanh</option>
                      <option value="COMPANY">Công ty / Doanh nghiệp</option>
                      <option value="INDIVIDUAL">Cá nhân kinh doanh</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mã số thuế (10 hoặc 13 số)
                    </label>
                    <input
                      type="text"
                      value={taxCode}
                      onChange={(e) => setTaxCode(e.target.value)}
                      placeholder="VD: 0312345678 hoặc 0312345678-001"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tên Hộ kinh doanh / Tên Công ty trên hóa đơn
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="VD: Hộ Kinh Doanh PetHouse Quận 3"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Địa chỉ đăng ký kinh doanh / Địa chỉ xuất hóa đơn
                    </label>
                    <input
                      type="text"
                      value={taxAddress}
                      onChange={(e) => setTaxAddress(e.target.value)}
                      placeholder="Địa chỉ ghi trên Giấy phép kinh doanh"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email nhận Hóa đơn điện tử
                    </label>
                    <input
                      type="email"
                      value={invoiceEmail}
                      onChange={(e) => setInvoiceEmail(e.target.value)}
                      placeholder="ketoan@cuahang.vn"
                      className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {profileError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {profileError}
                </div>
              )}
              {profileMsg && (
                <div className="mt-4 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  <Check className="h-4 w-4" />
                  {profileMsg}
                </div>
              )}

              <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingProfile ? "Đang lưu..." : "Lưu thông tin hồ sơ"}
                </button>
              </div>
            </form>
          )}

          {/* ================= TAB 5: SECURITY & SESSIONS ================= */}
          {activeTab === "security" && <AccountSecurityTab />}

          {/* ================= TAB 2: ORDER HISTORY ================= */}
          {activeTab === "orders" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Đơn hàng lịch sử ({initialOrders.length})
                </h2>
                <Link
                  href="/"
                  className="text-xs font-bold text-teal-700 hover:underline"
                >
                  + Đặt đơn mới
                </Link>
              </div>

              {reorderNotice && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
                  {reorderNotice}
                </div>
              )}

              {initialOrders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                  Bạn chưa có đơn hàng nào. Hãy chọn sản phẩm trên bảng giá sỉ
                  để bắt đầu!
                </div>
              ) : (
                initialOrders.map((o) => {
                  const st =
                    ORDER_STATUS_META[o.status] || ORDER_STATUS_META.PENDING;
                  const pm =
                    PAYMENT_STATUS_META[o.paymentStatus] ||
                    PAYMENT_STATUS_META.UNPAID;
                  return (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/orders/${o.id}`}
                            className="font-mono text-sm font-bold text-teal-800 hover:underline"
                          >
                            {o.orderCode}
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
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {formatDateTimeVN(o.createdAt)} ·{" "}
                          {o.itemCount} dòng SKU
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="text-right">
                          <div className="text-sm font-bold tabular-nums text-teal-700">
                            {formatVnd(o.totalAmount)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={reorderingId === o.id}
                          onClick={() => handleReorder(o.id)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Đặt lại
                        </button>
                        <Link
                          href={`/orders/${o.id}`}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-teal-700 px-3 text-xs font-bold text-white hover:bg-teal-800"
                        >
                          Chi tiết
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ================= TAB 3: NOTIFICATIONS ================= */}
          {activeTab === "notifications" && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  Thông báo ({unreadCount} chưa đọc)
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
                  >
                    <CheckCheck className="h-4 w-4" />
                    Đánh dấu tất cả đã đọc
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Hiện chưa có thông báo nào.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (!n.isRead) handleMarkOneRead(n.id);
                      }}
                      className={`flex items-start justify-between gap-3 px-5 py-4 transition-colors ${
                        n.isRead ? "bg-white" : "bg-teal-50/40"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {!n.isRead && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                          )}
                          <h3 className="text-xs font-bold text-slate-900 sm:text-sm">
                            {n.title}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {n.message}
                        </p>
                        <div className="mt-1.5 text-[10px] text-slate-400">
                          {formatDateTimeVN(n.createdAt)}
                        </div>
                      </div>
                      {n.linkUrl && (
                        <Link
                          href={n.linkUrl}
                          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:border-teal-600"
                        >
                          Xem →
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 4: VOUCHERS ================= */}
          {activeTab === "vouchers" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Kho Voucher ưu đãi sỉ ({vouchers.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Chọn &ldquo;Dùng ngay&rdquo; để áp dụng trực tiếp tại bước
                    đặt hàng
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {vouchers.map((v) => {
                  const isCopied = copiedCode === v.code;
                  return (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 font-mono text-xs font-bold text-teal-800">
                            <Sparkles className="h-3.5 w-3.5" />
                            {v.code}
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700">
                            {v.discountType === "FREESHIP"
                              ? "Miễn phí vận chuyển"
                              : v.discountType === "PERCENT"
                                ? `Giảm ${v.discountValue}%`
                                : `Giảm ${formatVnd(v.discountValue)}`}
                          </span>
                        </div>
                        <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                          {v.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {v.description}
                        </p>
                        <div className="mt-2 text-[11px] text-slate-500">
                          Đơn tối thiểu:{" "}
                          <strong className="tabular-nums text-slate-800">
                            {formatVnd(v.minOrderValue)}
                          </strong>{" "}
                          · HSD:{" "}
                          {formatDateVN(v.expiresAt)}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => handleCopyVoucher(v.code)}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Đã sao chép
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy mã
                            </>
                          )}
                        </button>
                        <Link
                          href={`/checkout?voucher=${encodeURIComponent(v.code)}`}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-teal-700 text-xs font-bold text-white hover:bg-teal-800"
                        >
                          Dùng ngay
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
