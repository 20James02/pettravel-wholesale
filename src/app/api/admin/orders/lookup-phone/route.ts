import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canManageCustomer } from "@/lib/admin-scope";
import { isValidContactPhone, normalizeContactPhone } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;

    const { searchParams } = new URL(request.url);
    const rawPhone = (searchParams.get("phone") || "").trim();
    if (!rawPhone || !isValidContactPhone(rawPhone, "WHATSAPP")) {
      return NextResponse.json(
        { customer: null, unlinkedOrdersCount: 0, valid: false },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const normalized = normalizeContactPhone(rawPhone);
    const phoneCandidates = Array.from(
      new Set([normalized, normalized.replace(/^\+/, ""), rawPhone])
    ).filter(Boolean);

    const [matched, unlinkedOrdersCount] = await Promise.all([
      prisma.user.findFirst({
        where: { phone: { in: phoneCandidates } },
        select: {
          id: true,
          role: true,
          ownerAdminId: true,
          fullName: true,
          shopName: true,
          phone: true,
          zaloPhone: true,
          address: true,
          defaultShippingMethod: true,
          busCargoNote: true,
        },
      }),
      prisma.order.count({
        where: { userId: null, assignedPhone: { in: phoneCandidates } },
      }),
    ]);

    const belongsToOtherBranch =
      Boolean(matched && matched.role === "CUSTOMER" && !canManageCustomer(auth.user, matched));
    const customer =
      matched && matched.role === "CUSTOMER" && !belongsToOtherBranch
        ? matched
        : null;

    return NextResponse.json(
      {
        valid: true,
        normalizedPhone: normalized,
        customer,
        belongsToOtherBranch,
        unlinkedOrdersCount,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/admin/orders/lookup-phone error:", err);
    return NextResponse.json(
      { error: "Không thể tra cứu số điện thoại" },
      { status: 500 }
    );
  }
}
