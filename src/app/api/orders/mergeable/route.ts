import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";

export async function GET() {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const orders = await prisma.order.findMany({
      where: {
        userId: user.id,
        status: { in: ["PENDING", "CONFIRMED"] },
        invoiceStatus: { notIn: ["DRAFT_SENT", "CUSTOMER_CONFIRMED", "ISSUED"] },
      },
      select: {
        id: true,
        orderCode: true,
        status: true,
        paymentStatus: true,
        invoiceStatus: true,
        subtotal: true,
        discountAmount: true,
        shippingFee: true,
        depositAmount: true,
        totalAmount: true,
        createdAt: true,
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    return NextResponse.json({
      orders: orders.map((o) => ({
        id: o.id,
        orderCode: o.orderCode,
        status: o.status,
        paymentStatus: o.paymentStatus,
        invoiceStatus: o.invoiceStatus,
        subtotal: o.subtotal,
        discountAmount: o.discountAmount,
        shippingFee: o.shippingFee,
        depositAmount: o.depositAmount,
        totalAmount: o.totalAmount,
        itemCount: o._count.items,
        createdAt: o.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/orders/mergeable error:", err);
    return NextResponse.json(
      { error: "Không thể tải danh sách đơn có thể gộp" },
      { status: 500 }
    );
  }
}
