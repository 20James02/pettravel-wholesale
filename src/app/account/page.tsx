import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AccountDashboard } from "@/components/AccountDashboard";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { translateTexts } from "@/lib/i18n/translator";
import {
  getResolvedUserTier,
  isVoucherEligibleForUser,
} from "@/lib/voucher-eligibility";
import { LOYALTY_TIER_MAP, LOYALTY_TIERS } from "@/lib/loyalty";
import type { OrderStatus, PaymentStatus } from "@/lib/order-workflow";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const [user, locale] = await Promise.all([
    getSessionUser(),
    getServerLocale(),
  ]);
  if (!user || user.mustChangePassword) {
    redirect("/login");
  }

  const [orders, notifications, rawVouchers, orderAgg, userTierKey, userUsedVouchers] =
    await Promise.all([
      prisma.order.findMany({
        where: { userId: user.id },
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.voucher.findMany({
        where: { isActive: true, expiresAt: { gt: new Date() } },
        orderBy: { minOrderValue: "asc" },
      }),
      prisma.order.aggregate({
        where: { userId: user.id, status: "COMPLETED" },
        _count: { id: true },
        _sum: { totalAmount: true },
      }),
      getResolvedUserTier(user.id),
      prisma.order.groupBy({
        by: ["voucherCode"],
        where: {
          userId: user.id,
          status: { not: "CANCELLED" },
          voucherCode: { not: "" },
        },
        _count: { id: true },
      }),
    ]);

  const usedByMe = new Map(
    userUsedVouchers.map((o) => [o.voucherCode.toUpperCase(), o._count.id])
  );
  const vouchers = rawVouchers.filter((v) => {
    if (!isVoucherEligibleForUser(v, user.id, userTierKey)) return false;
    if (v.usageLimit !== null && v.usedCount >= v.usageLimit) return false;
    const myUses = usedByMe.get(v.code.toUpperCase()) || 0;
    if (v.perUserLimit > 0 && myUses >= v.perUserLimit) return false;
    return true;
  });

  const tierMeta = LOYALTY_TIER_MAP[userTierKey] || LOYALTY_TIER_MAP.STANDARD;
  const tierIdx = LOYALTY_TIERS.findIndex((t) => t.key === tierMeta.key);
  const nextTierMeta =
    tierIdx >= 0 && tierIdx < LOYALTY_TIERS.length - 1
      ? LOYALTY_TIERS[tierIdx + 1]
      : null;

  let tMap = new Map<string, string>();
  if (locale !== "vi") {
    const texts: string[] = [
      tierMeta.label,
      tierMeta.perkSummary,
      ...(nextTierMeta ? [nextTierMeta.label] : []),
    ];
    for (const n of notifications) {
      texts.push(n.title, n.message);
    }
    for (const v of vouchers) {
      texts.push(v.title, v.description);
    }
    tMap = await translateTexts(texts, locale);
  }
  const tr = (s: string) => (locale === "vi" ? s : tMap.get(s.trim()) || s);

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <AccountDashboard
        initialUser={user}
        loyaltyTier={{
          key: tierMeta.key,
          label: tr(tierMeta.label),
          discountPercent: tierMeta.discountPercent,
          perkSummary: tr(tierMeta.perkSummary),
          badgeClass: tierMeta.badgeClass,
          nextTierLabel: nextTierMeta ? tr(nextTierMeta.label) : null,
          nextTierMinSpent: nextTierMeta ? nextTierMeta.minSpent : null,
        }}
        stats={{
          orderCount: orderAgg._count.id,
          totalSpent: orderAgg._sum.totalAmount ?? 0,
          unreadNotifications,
        }}
        initialOrders={orders.map((o) => ({
          id: o.id,
          orderCode: o.orderCode,
          status: o.status as OrderStatus,
          paymentStatus: o.paymentStatus as PaymentStatus,
          totalAmount: o.totalAmount,
          itemCount: o._count.items,
          createdAt: o.createdAt.toISOString(),
        }))}
        initialNotifications={notifications.map((n) => ({
          id: n.id,
          title: tr(n.title),
          message: tr(n.message),
          type: n.type,
          linkUrl: n.linkUrl,
          isRead: n.isRead,
          createdAt: n.createdAt.toISOString(),
        }))}
        vouchers={vouchers.map((v) => ({
          id: v.id,
          code: v.code,
          title: tr(v.title),
          description: tr(v.description),
          discountType: v.discountType,
          discountValue: v.discountValue,
          minOrderValue: v.minOrderValue,
          maxDiscount: v.maxDiscount,
          expiresAt: v.expiresAt.toISOString(),
        }))}
      />
    </Suspense>
  );
}
