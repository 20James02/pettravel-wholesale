import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("security:manage");
    if (auth.response) return auth.response;

    const { searchParams } = new URL(request.url);
    const action = (searchParams.get("action") || "").trim();
    const actorId = (searchParams.get("actorId") || "").trim();
    const q = (searchParams.get("q") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      100,
      Math.max(10, parseInt(searchParams.get("limit") || "40", 10) || 40)
    );

    const where: Record<string, unknown> = {};
    if (action) where.action = action;
    if (actorId) where.actorUserId = actorId;
    if (q) {
      where.OR = [
        { action: { contains: q, mode: "insensitive" } },
        { ipAddress: { contains: q, mode: "insensitive" } },
        { metadataJson: { contains: q, mode: "insensitive" } },
        {
          actorUser: {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { phone: { contains: q, mode: "insensitive" } },
            ],
          },
        },
      ];
    }

    const [total, logs, actors] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          action: true,
          ipAddress: true,
          userAgent: true,
          metadataJson: true,
          createdAt: true,
          actorUser: {
            select: { id: true, fullName: true, phone: true, role: true },
          },
          targetUser: {
            select: { id: true, fullName: true, phone: true, shopName: true },
          },
        },
      }),
      prisma.user.findMany({
        where: { role: { not: "CUSTOMER" } },
        select: { id: true, fullName: true, role: true },
        orderBy: { fullName: "asc" },
      }),
    ]);

    return NextResponse.json(
      {
        logs: logs.map((l) => {
          let metadata: Record<string, unknown> = {};
          try {
            metadata = JSON.parse(l.metadataJson || "{}");
          } catch {
            metadata = {};
          }
          return {
            id: l.id,
            action: l.action,
            ipAddress: l.ipAddress,
            userAgent: l.userAgent,
            metadata,
            createdAt: l.createdAt.toISOString(),
            actor: l.actorUser,
            target: l.targetUser,
          };
        }),
        actors,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/audit error:", err);
    return NextResponse.json(
      { error: "Không tải được nhật ký kiểm toán" },
      { status: 500 }
    );
  }
}
