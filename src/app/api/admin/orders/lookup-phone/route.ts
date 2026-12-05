import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isValidVnPhone, normalizePhone } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;

    const { searchParams } = new URL(request.url);
    const rawPhone = (searchParams.get("phone") || "").trim();
    if (!rawPhone || !isValidVnPhone(rawPhone)) {
      return NextResponse.json(
        { customer: null, unlinkedOrdersCount: 0, valid: false },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const normalized = normalizePhone(rawPhone);
    const [matched, unlinkedOrdersCount] = await Promise.all([
      prisma.user.findUnique({
        where: { phone: normalized },
        select: {
          id: true,
          role: true,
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
        where: { userId: null, assignedPhone: normalized },
      }),
    ]);

    const customer = matched && matched.role === "CUSTOMER" ? matched : null;

    return NextResponse.json(
      {
        valid: true,
        normalizedPhone: normalized,
        customer,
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
