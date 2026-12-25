import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendTelegramAlert } from "@/lib/telegram";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== "DROPSHIP") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const partner = await prisma.dropshipPartner.findUnique({
    where: { loginUserId: user.id },
    select: { id: true, code: true, name: true, ownerAdminId: true, address: true },
  });
  if (!partner) {
    return NextResponse.json({ error: "Partner not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const shippingAddress = String(body.shippingAddress || partner.address || "").trim().slice(0, 300);
  const note = String(body.note || "").trim().slice(0, 400);

  const aggMap = new Map<string, number>();
  for (const it of rawItems) {
    const vid = String(it?.variantId || "").trim();
    const qty = Math.max(0, Math.floor(Number(it?.qty) || 0));
    if (vid && qty > 0) aggMap.set(vid, (aggMap.get(vid) || 0) + qty);
  }
  const requested = Array.from(aggMap.entries()).map(([variantId, qty]) => ({
    variantId,
    qty,
  }));

  if (requested.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 sản phẩm và số lượng cần rút" },
      { status: 400 }
    );
  }
  if (!shippingAddress) {
    return NextResponse.json(
      { error: "Vui lòng nhập địa chỉ nhận hàng hoàn về shop" },
      { status: 400 }
    );
  }

  try {
    const withdrawal = await prisma.$transaction(async (tx) => {
      const snapshotItems: Array<{
        variantId: string;
        sku: string;
        productName: string;
        variantName: string;
        qty: number;
      }> = [];
      let totalUnits = 0;

      for (const reqItem of requested) {
        const stockRow = await tx.dropshipPartnerStock.findUnique({
          where: {
            partnerId_variantId: {
              partnerId: partner.id,
              variantId: reqItem.variantId,
            },
          },
          include: {
            variant: {
              select: {
                sku: true,
                color: true,
                size: true,
                product: { select: { name: true } },
              },
            },
          },
        });

        if (!stockRow || stockRow.qty < reqItem.qty) {
          throw new Error(
            `INSUFFICIENT:${stockRow?.variant.sku || reqItem.variantId}:${stockRow?.qty ?? 0}`
          );
        }

        // Atomic conditional SQL decrement prevents negative stock under concurrent requests
        const affected = await tx.$executeRaw`
          UPDATE "DropshipPartnerStock"
          SET "qty" = "qty" - ${reqItem.qty}, "updatedAt" = NOW()
          WHERE "partnerId" = ${partner.id}
            AND "variantId" = ${reqItem.variantId}
            AND "qty" >= ${reqItem.qty}
        `;
        if (Number(affected) === 0) {
          throw new Error(
            `INSUFFICIENT:${stockRow?.variant.sku || reqItem.variantId}:${stockRow?.qty ?? 0}`
          );
        }
        const updated = await tx.dropshipPartnerStock.findUniqueOrThrow({
          where: { id: stockRow.id },
          select: { qty: true },
        });

        const variantName = [stockRow.variant.color, stockRow.variant.size]
          .filter(Boolean)
          .join(" / ");

        snapshotItems.push({
          variantId: reqItem.variantId,
          sku: stockRow.variant.sku,
          productName: stockRow.variant.product.name,
          variantName,
          qty: reqItem.qty,
        });
        totalUnits += reqItem.qty;

        await tx.dropshipPartnerStockLog.create({
          data: {
            partnerId: partner.id,
            variantId: reqItem.variantId,
            sku: stockRow.variant.sku,
            productName: stockRow.variant.product.name,
            variantName,
            type: "WITHDRAW_OUT",
            qtyChange: -reqItem.qty,
            qtyAfter: updated.qty,
            note: note || `Yêu cầu rút hàng về shop (${shippingAddress})`,
            actorUserId: user.id,
          },
        });
      }

      return tx.dropshipStockWithdrawal.create({
        data: {
          partnerId: partner.id,
          status: "REQUESTED",
          itemsJson: JSON.stringify(snapshotItems),
          totalUnits,
          shippingAddress,
          note,
        },
      });
    });

    const adminProfile = partner.ownerAdminId
      ? await prisma.adminProfile.findUnique({
          where: { userId: partner.ownerAdminId },
          select: { telegramBotToken: true, telegramChatId: true },
        })
      : null;

    sendTelegramAlert(
      [
        `📦 <b>YÊU CẦU RÚT HÀNG KHO RIÊNG DROPSHIP</b>`,
        `• Đối tác: <b>${partner.name}</b> (${partner.code})`,
        `• Tổng số lượng: <b>${withdrawal.totalUnits} SP</b>`,
        `• Địa chỉ gửi về: ${shippingAddress}`,
        note ? `• Ghi chú: ${note}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      adminProfile?.telegramBotToken && adminProfile?.telegramChatId
        ? {
            botToken: adminProfile.telegramBotToken,
            chatId: adminProfile.telegramChatId,
          }
        : undefined
    ).catch(() => {});

    return NextResponse.json({ ok: true, withdrawal }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("INSUFFICIENT:")) {
      const [, sku, avail] = msg.split(":");
      return NextResponse.json(
        { error: `SKU ${sku} trong kho riêng chỉ còn ${avail} SP` },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Không thể tạo phiếu yêu cầu rút hàng" },
      { status: 500 }
    );
  }
}
