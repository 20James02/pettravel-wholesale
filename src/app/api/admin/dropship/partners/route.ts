import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { getAdminOrderTagSnapshot } from "@/lib/admin-scope";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import {
  generateWebhookSecret,
  getEffectiveAdminOwnerId,
  isSafeExternalHttpsUrl,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

const createPartnerSchema = z.object({
  code: z.string().trim().max(30).optional().default(""),
  name: z.string().trim().min(2, "Tên đối tác tối thiểu 2 ký tự").max(120),
  contactName: z.string().trim().max(100).optional().default(""),
  zaloPhone: z.string().trim().min(8, "Nhập SĐT Zalo liên hệ công nợ").max(30),
  phone: z.string().trim().max(30).optional().default(""),
  email: z.string().trim().max(120).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  channels: z.string().trim().max(200).optional().default("Shopee, TikTok Shop"),
  billingNote: z.string().trim().max(400).optional().default(""),
  internalNote: z.string().trim().max(500).optional().default(""),
  safetyStockBuffer: z.number().int().min(0).max(500).optional().default(0),
  packingFeePerItem: z.number().int().min(0).max(500_000).optional().default(0),
  creditLimit: z.number().int().min(0).max(2_000_000_000).optional().default(0),
  rateLimitPerMin: z.number().int().min(10).max(2000).optional().default(120),
  webhookUrl: z.string().trim().max(1000).optional().default(""),
  webhookEnabled: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const ownerAdminId = getEffectiveAdminOwnerId(auth.user);
    const partnerWhere: Prisma.DropshipPartnerWhereInput = ownerAdminId
      ? { ownerAdminId }
      : {};

    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const partners = await prisma.dropshipPartner.findMany({
      where: partnerWhere,
      include: {
        loginUser: {
          select: {
            id: true,
            phone: true,
            email: true,
            fullName: true,
            role: true,
            status: true,
            mustChangePassword: true,
            lastLoginAt: true,
          },
        },
        apiKeys: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            keyPrefix: true,
            scopes: true,
            ipWhitelist: true,
            lastUsedAt: true,
            lastUsedIp: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
          },
        },
        partnerStocks: {
          where: { qty: { gt: 0 } },
          select: { qty: true },
        },
        _count: {
          select: {
            orders: true,
            debtLedger: true,
            dropProducts: true,
          },
        },
      },
      orderBy: [{ status: "asc" }, { debtBalance: "desc" }, { createdAt: "desc" }],
    });

    const partnerIds = partners.map((p) => p.id);
    const scopedFilter =
      partnerIds.length > 0 ? { in: partnerIds } : { in: ["__none__"] };

    const [
      recentOrders,
      recentLogs,
      recentWebhooks,
      orders30dStats,
      cancelled30dCount,
      apiLogs24h,
      profitItems30d,
    ] = await Promise.all([
      prisma.order.findMany({
        where: {
          source: "DROPSHIP_API",
          dropshipPartnerId: scopedFilter,
        },
        select: {
          id: true,
          orderCode: true,
          externalOrderCode: true,
          dropshipPartnerId: true,
          dropshipPartner: { select: { code: true, name: true, zaloPhone: true } },
          status: true,
          paymentStatus: true,
          shippingName: true,
          shippingPhone: true,
          blindShipping: true,
          carrierName: true,
          trackingCode: true,
          shippingLabelUrl: true,
          shippingLabelFileName: true,
          shippingLabelStorageKey: true,
          subtotal: true,
          packingFee: true,
          totalAmount: true,
          returnStatus: true,
          returnFaultParty: true,
          returnNote: true,
          returnVideoStorageKey: true,
          returnVideoFileName: true,
          returnVideoExpiresAt: true,
          returnItemsJson: true,
          returnDisputeStatus: true,
          returnDisputeNote: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              variantId: true,
              sku: true,
              productName: true,
              variantName: true,
              quantity: true,
              unitPrice: true,
              lineTotal: true,
              stockSource: true,
              imageUrl: true,
            },
          },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.dropshipApiLog.findMany({
        where: ownerAdminId ? { partnerId: scopedFilter } : {},
        include: {
          partner: { select: { code: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.dropshipWebhookDelivery.findMany({
        where: { partnerId: scopedFilter },
        include: {
          partner: { select: { code: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.order.aggregate({
        where: {
          source: "DROPSHIP_API",
          dropshipPartnerId: scopedFilter,
          createdAt: { gte: last30d },
          status: { not: "CANCELLED" },
        },
        _sum: { totalAmount: true, packingFee: true },
        _count: { _all: true },
      }),
      prisma.order.count({
        where: {
          source: "DROPSHIP_API",
          dropshipPartnerId: scopedFilter,
          createdAt: { gte: last30d },
          status: "CANCELLED",
        },
      }),
      prisma.dropshipApiLog.findMany({
        where: {
          ...(ownerAdminId ? { partnerId: scopedFilter } : {}),
          createdAt: { gte: last24h },
        },
        select: {
          endpoint: true,
          statusCode: true,
          errorCode: true,
          durationMs: true,
        },
      }),
      auth.user.role === "ADMIN"
        ? prisma.orderItem.findMany({
            where: {
              order: {
                source: "DROPSHIP_API",
                dropshipPartnerId: scopedFilter,
                createdAt: { gte: last30d },
                status: { not: "CANCELLED" },
              },
            },
            select: {
              quantity: true,
              unitCost: true,
              lineTotal: true,
              order: { select: { dropshipPartnerId: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const total24hCalls = apiLogs24h.length;
    const error24hCalls = apiLogs24h.filter((l) => l.statusCode >= 400).length;
    const rateLimited24h = apiLogs24h.filter((l) => l.statusCode === 429).length;
    const oosRejects24h = apiLogs24h.filter(
      (l) => l.errorCode === "OUT_OF_STOCK"
    ).length;
    const avgLatencyMs =
      total24hCalls > 0
        ? Math.round(
            apiLogs24h.reduce((s, l) => s + (l.durationMs || 0), 0) / total24hCalls
          )
        : 0;

    // Endpoint breakdown
    const epMap = new Map<
      string,
      { endpoint: string; calls: number; errors: number; totalMs: number }
    >();
    for (const l of apiLogs24h) {
      const cur = epMap.get(l.endpoint) || {
        endpoint: l.endpoint,
        calls: 0,
        errors: 0,
        totalMs: 0,
      };
      cur.calls += 1;
      if (l.statusCode >= 400) cur.errors += 1;
      cur.totalMs += l.durationMs || 0;
      epMap.set(l.endpoint, cur);
    }
    const endpointStats = Array.from(epMap.values())
      .map((e) => ({
        endpoint: e.endpoint,
        calls: e.calls,
        errors: e.errors,
        avgMs: e.calls > 0 ? Math.round(e.totalMs / e.calls) : 0,
      }))
      .sort((a, b) => b.calls - a.calls);

    const isFullAdmin = auth.user.role === "ADMIN";
    const partnerProfit30dMap = new Map<string, number>();
    let totalGrossProfit30d = 0;
    if (isFullAdmin) {
      for (const it of profitItems30d) {
        const profit = it.lineTotal - (it.unitCost || 0) * it.quantity;
        totalGrossProfit30d += profit;
        const pid = it.order.dropshipPartnerId;
        if (pid) {
          partnerProfit30dMap.set(pid, (partnerProfit30dMap.get(pid) || 0) + profit);
        }
      }
    }

    const returned30dList = recentOrders.filter(
      (o) =>
        (o.status === "RETURNED" || o.returnStatus !== "NONE") &&
        new Date(o.createdAt) >= last30d
    );
    const warehouseFault30d = returned30dList.filter(
      (o) => o.returnFaultParty === "WAREHOUSE_FAULT"
    ).length;
    const sellerFault30d = returned30dList.filter(
      (o) => o.returnFaultParty === "SELLER_OR_CARRIER"
    ).length;
    const disputedReturnsCount = recentOrders.filter(
      (o) => o.returnDisputeStatus === "DISPUTED"
    ).length;
    const totalPartnerStockUnits = partners.reduce(
      (s, p) => s + p.partnerStocks.reduce((x, st) => x + st.qty, 0),
      0
    );

    const totalOrders30d = orders30dStats._count._all + cancelled30dCount;
    const revenue30dVal = orders30dStats._sum.totalAmount || 0;
    const packingFees30d = orders30dStats._sum.packingFee || 0;
    const summary = {
      totalPartners: partners.length,
      activePartners: partners.filter((p) => p.status === "ACTIVE").length,
      totalActiveKeys: partners.reduce(
        (s, p) => s + p.apiKeys.filter((k) => !k.revokedAt).length,
        0
      ),
      totalDebtBalance: partners.reduce((s, p) => s + p.debtBalance, 0),
      totalPaidAmount: partners.reduce((s, p) => s + p.totalPaidAmount, 0),
      totalOrderedAmount: partners.reduce((s, p) => s + p.totalOrderedAmount, 0),
      revenue30d: revenue30dVal,
      packingFees30d,
      returnedOrders30d: returned30dList.length,
      returnRate30d:
        orders30dStats._count._all > 0
          ? Math.round((returned30dList.length / orders30dStats._count._all) * 1000) / 10
          : 0,
      warehouseFault30d,
      sellerFault30d,
      disputedReturnsCount,
      totalPartnerStockUnits,
      ...(isFullAdmin
        ? {
            grossProfit30d: totalGrossProfit30d,
            grossMargin30d:
              revenue30dVal > 0
                ? Math.round((totalGrossProfit30d / revenue30dVal) * 1000) / 10
                : 0,
          }
        : {}),
      validOrders30d: orders30dStats._count._all,
      cancelledOrders30d: cancelled30dCount,
      cancelRate30d:
        totalOrders30d > 0
          ? Math.round((cancelled30dCount / totalOrders30d) * 1000) / 10
          : 0,
      apiCalls24h: total24hCalls,
      apiErrors24h: error24hCalls,
      apiErrorRate24h:
        total24hCalls > 0
          ? Math.round((error24hCalls / total24hCalls) * 1000) / 10
          : 0,
      avgLatencyMs,
      rateLimited24h,
      oosRejects24h,
    };

    const withdrawals = await prisma.dropshipStockWithdrawal.findMany({
      where: ownerAdminId ? { partner: { ownerAdminId } } : undefined,
      include: {
        partner: { select: { id: true, code: true, name: true, zaloPhone: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    });

    return NextResponse.json({
      summary: {
        ...summary,
        pendingWithdrawalsCount: withdrawals.filter((w) => w.status === "REQUESTED").length,
      },
      withdrawals,
      endpointStats,
      partners: partners.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        contactName: p.contactName,
        zaloPhone: p.zaloPhone,
        phone: p.phone,
        email: p.email,
        address: p.address,
        channels: p.channels,
        billingNote: p.billingNote,
        internalNote: p.internalNote,
        status: p.status,
        ownerAdminId: p.ownerAdminId,
        ownerAdminTag: p.ownerAdminTag,
        ownerAdminColor: p.ownerAdminColor,
        safetyStockBuffer: p.safetyStockBuffer,
        packingFeePerItem: p.packingFeePerItem,
        partnerStockUnits: p.partnerStocks.reduce((x, st) => x + st.qty, 0),
        creditLimit: p.creditLimit,
        debtBalance: p.debtBalance,
        totalOrderedAmount: p.totalOrderedAmount,
        totalPaidAmount: p.totalPaidAmount,
        rateLimitPerMin: p.rateLimitPerMin,
        webhookUrl: p.webhookUrl,
        webhookSecret: p.webhookSecret,
        webhookEnabled: p.webhookEnabled,
        orderCount: p._count.orders,
        ledgerCount: p._count.debtLedger,
        dropProductCount: p._count.dropProducts,
        ...(isFullAdmin ? { grossProfit30d: partnerProfit30dMap.get(p.id) || 0 } : {}),
        loginUser: p.loginUser,
        apiKeys: p.apiKeys,
        createdAt: p.createdAt,
      })),
      recentOrders,
      recentLogs,
      recentWebhooks,
    });
  } catch (err) {
    console.error("GET /api/admin/dropship/partners error:", err);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu đối tác Dropship" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => null);
    const parsed = createPartnerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin đối tác chưa hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.webhookUrl && !isSafeExternalHttpsUrl(d.webhookUrl)) {
      return NextResponse.json(
        { error: "Webhook URL phải là địa chỉ HTTPS công khai hợp lệ" },
        { status: 400 }
      );
    }

    // Generate or normalize partner code
    let code = d.code.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!code) {
      const count = await prisma.dropshipPartner.count();
      code = `DS-${String(count + 1).padStart(3, "0")}`;
      const exists = await prisma.dropshipPartner.findUnique({ where: { code } });
      if (exists) code = `DS-${Date.now().toString().slice(-5)}`;
    } else {
      const exists = await prisma.dropshipPartner.findUnique({ where: { code } });
      if (exists) {
        return NextResponse.json(
          { error: `Mã đối tác '${code}' đã tồn tại` },
          { status: 409 }
        );
      }
    }

    const effectiveOwnerId =
      auth.user.role === "ADMIN"
        ? auth.user.id
        : (auth.user.ownerAdminId ?? auth.user.id);
    const tagSnap = await getAdminOrderTagSnapshot(effectiveOwnerId);

    const created = await prisma.dropshipPartner.create({
      data: {
        code,
        name: d.name,
        contactName: d.contactName,
        zaloPhone: d.zaloPhone,
        phone: d.phone || d.zaloPhone,
        email: d.email,
        address: d.address,
        channels: d.channels,
        billingNote: d.billingNote,
        internalNote: d.internalNote,
        status: "ACTIVE",
        ownerAdminId: effectiveOwnerId,
        ownerAdminTag: tagSnap.ownerAdminTag,
        ownerAdminColor: tagSnap.ownerAdminColor,
        safetyStockBuffer: d.safetyStockBuffer,
        packingFeePerItem: d.packingFeePerItem,
        creditLimit: d.creditLimit,
        rateLimitPerMin: d.rateLimitPerMin,
        webhookUrl: d.webhookUrl,
        webhookSecret: generateWebhookSecret(),
        webhookEnabled: Boolean(d.webhookEnabled && d.webhookUrl),
      },
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_CREATED_DROPSHIP_PARTNER",
      ipAddress,
      userAgent,
      metadata: { partnerId: created.id, code: created.code, name: created.name },
    });

    return NextResponse.json({ ok: true, partner: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/dropship/partners error:", err);
    return NextResponse.json(
      { error: "Không thể tạo đối tác Dropship" },
      { status: 500 }
    );
  }
}
