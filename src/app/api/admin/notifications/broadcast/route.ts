import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { buildOwnedScopeWhere } from "@/lib/admin-scope";
import { isSafeInternalPath } from "@/lib/security";
import { resolveCustomerTier } from "@/lib/loyalty";

const broadcastSchema = z.object({
  title: z.string().trim().min(2).max(150),
  message: z.string().trim().min(5).max(1000),
  type: z.enum(["SYSTEM", "VOUCHER", "ORDER"]).optional().default("SYSTEM"),
  linkUrl: z.string().trim().max(200).optional().default("/"),
  targetScope: z.enum(["ALL", "TIER", "SPECIFIC_USERS"]).optional().default("ALL"),
  targetTiers: z.array(z.string()).optional().default([]),
  targetUserIds: z.array(z.string()).optional().default([]),
});

export async function POST(request: Request) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = broadcastSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng nhập tiêu đề và nội dung thông báo" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (!isSafeInternalPath(d.linkUrl)) {
    return NextResponse.json(
      { error: "Đường dẫn thông báo chỉ được phép là đường dẫn nội bộ bắt đầu bằng /" },
      { status: 400 }
    );
  }

  const ownerScope = buildOwnedScopeWhere(auth.user);
  let recipientIds: string[] = [];

  if (d.targetScope === "SPECIFIC_USERS") {
    const clean = Array.from(new Set(d.targetUserIds.map((s) => s.trim()).filter(Boolean)));
    if (clean.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 khách hàng để gửi thông báo riêng" },
        { status: 400 }
      );
    }
    const users = await prisma.user.findMany({
      where: {
        id: { in: clean },
        role: "CUSTOMER",
        isActive: true,
        status: "ACTIVE",
        ...ownerScope,
      },
      select: { id: true },
    });
    recipientIds = users.map((u) => u.id);
  } else {
    const dealers = await prisma.user.findMany({
      where: {
        role: "CUSTOMER",
        isActive: true,
        status: "ACTIVE",
        ...ownerScope,
      },
      select: { id: true, loyaltyTier: true },
    });
    if (d.targetScope === "ALL") {
      recipientIds = dealers.map((u) => u.id);
    } else {
      const allowedTiers = new Set(
        d.targetTiers.map((t) => t.trim().toUpperCase()).filter(Boolean)
      );
      if (allowedTiers.size === 0) {
        return NextResponse.json(
          { error: "Vui lòng chọn ít nhất 1 hạng khách hàng" },
          { status: 400 }
        );
      }
      const spendAgg = await prisma.order.groupBy({
        by: ["userId"],
        where: { status: { not: "CANCELLED" } },
        _sum: { totalAmount: true },
      });
      const spendMap = new Map(
        spendAgg.map((a) => [a.userId, a._sum.totalAmount || 0])
      );
      recipientIds = dealers
        .filter((u) => {
          const { meta } = resolveCustomerTier(u.loyaltyTier, spendMap.get(u.id) || 0);
          return allowedTiers.has(meta.key);
        })
        .map((u) => u.id);
    }
  }

  if (recipientIds.length === 0) {
    return NextResponse.json({
      ok: true,
      sentCount: 0,
      message: "Không có khách hàng nào thuộc nhóm đã chọn.",
    });
  }

  await prisma.notification.createMany({
    data: recipientIds.map((userId) => ({
      userId,
      title: d.title,
      message: d.message,
      type: d.type,
      linkUrl: d.linkUrl,
    })),
  });

  return NextResponse.json({
    ok: true,
    sentCount: recipientIds.length,
    message: `Đã gửi thông báo ưu đãi tới ${recipientIds.length} khách hàng.`,
  });
}
