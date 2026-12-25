import { NextRequest, NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessDropshipPartner,
  getEffectiveAdminOwnerId,
} from "@/lib/dropship";

export async function GET() {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  const ownerAdminId = getEffectiveAdminOwnerId(auth.user);
  const withdrawals = await prisma.dropshipStockWithdrawal.findMany({
    where: ownerAdminId ? { partner: { ownerAdminId } } : undefined,
    include: {
      partner: { select: { id: true, code: true, name: true, zaloPhone: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ withdrawals });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminPermission("orders:edit");
  if (auth.response) return auth.response;

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "").trim();
  const status = String(body.status || "").trim().toUpperCase();
  const trackingCode = String(body.trackingCode || "").trim().slice(0, 100);
  const adminNote = String(body.adminNote || "").trim().slice(0, 400);

  if (!id || !["APPROVED", "SHIPPED", "REJECTED"].includes(status)) {
    return NextResponse.json({ error: "Dữ liệu cập nhật không hợp lệ" }, { status: 400 });
  }

  const existing = await prisma.dropshipStockWithdrawal.findUnique({
    where: { id },
    include: {
      partner: {
        select: { id: true, name: true, ownerAdminId: true, loginUserId: true },
      },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy phiếu rút hàng" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, existing.partner)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (existing.status === "REJECTED" || existing.status === "SHIPPED") {
    return NextResponse.json(
      { error: "Phiếu rút hàng đã ở trạng thái kết thúc" },
      { status: 409 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Atomic status transition guard so concurrent REJECTED clicks cannot double-restore stock
    const claimed = await tx.dropshipStockWithdrawal.updateMany({
      where: {
        id,
        status: { in: ["REQUESTED", "APPROVED"] },
      },
      data: {
        status,
        ...(trackingCode ? { trackingCode } : {}),
        ...(adminNote ? { adminNote } : {}),
      },
    });
    if (claimed.count === 0) return null;

    // If rejecting, restore private stock & log restoration
    if (status === "REJECTED") {
      let items: Array<{
        variantId: string;
        sku: string;
        productName: string;
        variantName: string;
        qty: number;
      }> = [];
      try {
        items = JSON.parse(existing.itemsJson);
      } catch {
        items = [];
      }

      for (const it of items) {
        if (!it.variantId || it.qty <= 0) continue;
        const row = await tx.dropshipPartnerStock.upsert({
          where: {
            partnerId_variantId: {
              partnerId: existing.partnerId,
              variantId: it.variantId,
            },
          },
          update: { qty: { increment: it.qty } },
          create: {
            partnerId: existing.partnerId,
            variantId: it.variantId,
            qty: it.qty,
          },
        });
        await tx.dropshipPartnerStockLog.create({
          data: {
            partnerId: existing.partnerId,
            variantId: it.variantId,
            sku: it.sku,
            productName: it.productName,
            variantName: it.variantName || "",
            type: "WITHDRAW_REJECT_RESTORE",
            qtyChange: it.qty,
            qtyAfter: row.qty,
            note: adminNote || "Admin từ chối phiếu rút hàng — hoàn tồn kho riêng",
            actorUserId: auth.user.id,
          },
        });
      }
    }

    const w = await tx.dropshipStockWithdrawal.findUniqueOrThrow({
      where: { id },
    });

    if (existing.partner.loginUserId) {
      const titleMap: Record<string, string> = {
        APPROVED: "Phiếu rút hàng kho riêng đã được duyệt",
        SHIPPED: `Kho đã gửi trả ${existing.totalUnits} SP kho riêng về shop`,
        REJECTED: "Phiếu rút hàng kho riêng bị từ chối (đã hoàn tồn)",
      };
      await tx.notification.create({
        data: {
          userId: existing.partner.loginUserId,
          type: "ORDER",
          title: titleMap[status] || "Cập nhật phiếu rút hàng kho riêng",
          message: [
            trackingCode ? `Mã vận đơn: ${trackingCode}` : null,
            adminNote || null,
          ]
            .filter(Boolean)
            .join(" · ") || `Tổng ${existing.totalUnits} SP`,
          linkUrl: "/dropship",
        },
      });
    }

    return w;
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Phiếu rút hàng vừa được xử lý trước đó" },
      { status: 409 }
    );
  }

  return NextResponse.json({ ok: true, withdrawal: updated });
}
