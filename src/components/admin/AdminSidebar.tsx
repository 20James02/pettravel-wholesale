"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  LayoutDashboard,
  ClipboardList,
  FileText,
  Package,
  Warehouse,
  Users,
  Megaphone,
  BookOpen,
  Settings,
  ShieldCheck,
  Menu,
  X,
  ArrowLeft,
  PlugZap,
} from "lucide-react";
import {
  ROLE_LABELS,
  hasPermission,
  type AdminPermission,
  type UserRole,
} from "@/lib/rbac";

interface AdminSidebarProps {
  userName: string;
  userRole: UserRole;
  pendingOrdersCount: number;
  pendingInvoicesCount: number;
  lowStockCount: number;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission: AdminPermission;
  badge?: number;
  badgeColor?: string;
  exact?: boolean;
}

export function AdminSidebar({
  userName,
  userRole,
  pendingOrdersCount,
  pendingInvoicesCount,
  lowStockCount,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const allNavItems: NavItem[] = [
    {
      href: "/admin",
      label: "Tổng quan & Báo cáo",
      icon: LayoutDashboard,
      permission: "dashboard:view",
      exact: true,
    },
    {
      href: "/admin/analytics",
      label: "Đo lường hành vi",
      icon: Activity,
      permission: "orders:view",
    },
    {
      href: "/admin/orders",
      label: "Đơn hàng",
      icon: ClipboardList,
      permission: "orders:view",
      badge: pendingOrdersCount,
      badgeColor: "bg-amber-500 text-white",
    },
    {
      href: "/admin/invoices",
      label: "Hóa đơn điện tử",
      icon: FileText,
      permission: "invoices:manage",
      badge: pendingInvoicesCount,
      badgeColor: "bg-rose-600 text-white",
    },
    {
      href: "/admin/products",
      label: "Sản phẩm",
      icon: Package,
      permission: "products:manage",
    },
    {
      href: "/admin/inventory",
      label: "Kho hàng (Live)",
      icon: Warehouse,
      permission: "products:manage",
      badge: lowStockCount > 0 ? lowStockCount : undefined,
      badgeColor: "bg-amber-100 text-amber-900",
    },
    {
      href: "/admin/customers",
      label: "Đại lý (CRM)",
      icon: Users,
      permission: "customers:manage",
    },
    {
      href: "/admin/dropship",
      label: "Dropship & API",
      icon: PlugZap,
      permission: "customers:manage",
    },
    {
      href: "/admin/marketing",
      label: "Voucher & Thông báo",
      icon: Megaphone,
      permission: "marketing:manage",
    },
    {
      href: "/admin/posts",
      label: "Bài viết SEO",
      icon: BookOpen,
      permission: "marketing:manage",
    },
    {
      href: "/admin/settings",
      label: "Cấu hình hệ thống",
      icon: Settings,
      permission: "settings:manage",
    },
    {
      href: "/admin/security",
      label: "Nhân sự & Bảo mật",
      icon: ShieldCheck,
      permission: "security:manage",
    },
  ];
  const navItems = allNavItems.filter((item) =>
    hasPermission(userRole, item.permission)
  );

  const isActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderLinks = (onSelect?: () => void) => (
    <nav className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onSelect}
            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition-colors ${
              active
                ? "bg-teal-700 text-white shadow-xs"
                : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </span>
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  active
                    ? "bg-white/20 text-white"
                    : item.badgeColor || "bg-slate-200 text-slate-700"
                }`}
              >
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Mobile Bar */}
      <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 lg:hidden print:hidden">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold text-slate-900">
            Trung tâm Quản trị LyePet WholeSale
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {userName} · {ROLE_LABELS[userRole]}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        >
          <Menu className="h-4 w-4 shrink-0" />
          Menu Admin
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex bg-slate-900/50 lg:hidden print:hidden">
          <div className="flex h-full w-72 flex-col justify-between bg-white p-4 shadow-2xl">
            <div>
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="text-sm font-bold text-teal-800">
                    LyePet WholeSale Admin
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {ROLE_LABELS[userRole]}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderLinks(() => setMobileOpen(false))}
            </div>

            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Về trang bán hàng
            </Link>
          </div>
          <div className="flex-1" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-60 shrink-0 lg:block print:hidden">
        <div className="sticky top-20 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="border-b border-slate-100 px-1 pb-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-teal-700">
              Admin Workspace
            </div>
            <div className="mt-0.5 truncate text-sm font-bold text-slate-900">
              {userName}
            </div>
            <div className="text-[11px] text-slate-500">
              {ROLE_LABELS[userRole]}
            </div>
          </div>

          {renderLinks()}

          <div className="border-t border-slate-100 pt-3">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Về trang bán sỉ
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
