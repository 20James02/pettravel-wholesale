import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireDropshipPartner } from "@/lib/auth";
import { broadcastInventoryWebhook } from "@/lib/dropship";
import {
  MAX_SHIPPING_LABEL_BYTES,
  buildShippingLabelStorageKey,
  deleteShippingLabel,
  detectShippingLabelFile,
  saveShippingLabel,
} from "@/lib/shipping-label-storage";
import { hashRequestPayload } from "@/lib/dropship";
import { generateOrderCode } from "@/lib/security";
import { checkRateLimitPersistent } from "@/lib/rate-limit";
import { getEffectiveUnitPrice, parseTierPrices } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import {
  notifyLowStockTelegram,
  notifyNewOrderTelegram,
} from "@/lib/telegram";

export const dynamic = "force-dynamic";

class PortalStockError extends Error {}
class PortalCreditError extends Error {}

const itemsSchema = z
  .array(
    z.object({
      variantId: z.string().min(1),
      quantity: z.number().int().positive().max(10_000),
      stockSource: z
        .enum(["MAIN_WAREHOUSE", "PARTNER_RETURN_STOCK"])
        .optional()
        .default("MAIN_WAREHOUSE"),
    })
  )
  .min(1, "Vui lòng chọn ít nhất 1 phân loại sản phẩm")
  .max(100);

export async function POST(request: Request) {
  const auth = await requireDropshipPartner();
  if (auth.response) return auth.response;
  const { user, partner } = auth;

  const rl = await checkRateLimitPersistent(
    `ds-portal-order:${partner.id}`,
    30,
    5 * 60 * 1000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Bạn thao tác tạo đơn quá nhanh, vui lòng thử lại sau ít phút" },
      { status: 429 }
    );
  }

  let savedStorageKey: string | null = null;
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawItemsJson = String(formData.get("itemsJson") || "[]");
    const clientRequestId = String(formData.get("clientRequestId") || "")
      .trim()
      .slice(0, 120);
    const externalOrderCodeInput = String(
      formData.get("externalOrderCode") || ""
    )
      .trim()
      .slice(0, 80);
    const carrierName = String(formData.get("carrierName") || "")
      .trim()
      .slice(0, 80);
    const trackingCode = String(formData.get("trackingCode") || "")
      .trim()
      .slice(0, 100);
    const note = String(formData.get("note") || "")
      .trim()
      .slice(0, 500);

    // 0. Double-submit Idempotency guard (prevents duplicate stock deduction & double debt charge)
    const idemKey = clientRequestId
      ? `portal:${clientRequestId}`
      : externalOrderCodeInput
        ? `portal-ext:${externalOrderCodeInput}`
        : "";
    if (idemKey) {
      const existingIdem = await prisma.dropshipIdempotencyKey.findUnique({
        where: {
          partnerId_idempotencyKey: {
            partnerId: partner.id,
            idempotencyKey: idemKey,
          },
        },
      });
      if (existingIdem) {
        return new Response(existingIdem.responseJson, {
          status: existingIdem.statusCode,
          headers: {
            "Content-Type": "application/json",
            "X-Idempotent-Replayed": "true",
          },
        });
      }
    }

    // 1. Validate shipping label PDF / Image file (REQUIRED)
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng tải lên file mã vận đơn (PDF, PNG, JPG hoặc WebP)" },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_SHIPPING_LABEL_BYTES) {
      return NextResponse.json(
        { error: "File mã vận đơn không được vượt quá 5MB" },
        { status: 400 }
      );
    }
    const fileBuf = Buffer.from(await file.arrayBuffer());
    const detected = detectShippingLabelFile(fileBuf);
    if (!detected) {
      return NextResponse.json(
        { error: "File không hợp lệ. Chỉ chấp nhận file PDF, PNG, JPG hoặc WebP." },
        { status: 400 }
      );
    }

    // 2. Validate items
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawItemsJson);
    } catch {
      return NextResponse.json(
        { error: "Danh sách sản phẩm đặt không hợp lệ" },
        { status: 400 }
      );
    }
    const itemsParsed = itemsSchema.safeParse(parsedRaw);
    if (!itemsParsed.success) {
      return NextResponse.json(
        { error: itemsParsed.error.issues[0]?.message || "Vui lòng chọn sản phẩm" },
        { status: 400 }
      );
    }

    // Aggregate duplicate (variantId + stockSource)
    const aggMap = new Map<
      string,
      {
        variantId: string;
        quantity: number;
        stockSource: "MAIN_WAREHOUSE" | "PARTNER_RETURN_STOCK";
      }
    >();
    for (const it of itemsParsed.data) {
      const key = `${it.variantId}::${it.stockSource}`;
      const prev = aggMap.get(key);
      if (prev) {
        prev.quantity += it.quantity;
      } else {
        aggMap.set(key, {
          variantId: it.variantId,
          quantity: it.quantity,
          stockSource: it.stockSource,
        });
      }
    }
    const aggregatedEntries = Array.from(aggMap.values());
    const variantIds = Array.from(new Set(aggregatedEntries.map((x) => x.variantId)));

    // Fetch variants, partner's curated Drop products, AND partner's private return stock
    const [dbVariants, dropLinks, partnerStockRows] = await Promise.all([
      prisma.productVariant.findMany({
        where: {
          id: { in: variantIds },
          isActive: true,
          product: { isActive: true },
        },
        include: { product: { select: { id: true, code: true, name: true, imageUrl: true } } },
      }),
      prisma.dropshipPartnerProduct.findMany({
        where: { partnerId: partner.id },
        select: { productId: true },
      }),
      prisma.dropshipPartnerStock.findMany({
        where: { partnerId: partner.id, variantId: { in: variantIds } },
        select: { variantId: true, qty: true },
      }),
    ]);

    const dropProductSet = new Set(dropLinks.map((d) => d.productId));
    const partnerStockMap = new Map(partnerStockRows.map((s) => [s.variantId, s.qty]));
    const variantMap = new Map(dbVariants.map((v) => [v.id, v]));
    const buffer = Math.max(0, partner.safetyStockBuffer || 0);

    const orderItemsData: Array<{
      variantId: string;
      sku: string;
      productCode: string;
      productName: string;
      variantName: string;
      imageUrl: string;
      packUnit: string;
      quantity: number;
      unitPrice: number;
      unitCost: number;
      lineTotal: number;
      stockSource: "MAIN_WAREHOUSE" | "PARTNER_RETURN_STOCK";
    }> = [];

    for (const entry of aggregatedEntries) {
      const v = variantMap.get(entry.variantId);
      if (!v) {
        return NextResponse.json(
          { error: "Có phân loại sản phẩm không tồn tại hoặc đã ngừng bán" },
          { status: 400 }
        );
      }
      if (entry.stockSource === "PARTNER_RETURN_STOCK") {
        const ownAvail = partnerStockMap.get(v.id) || 0;
        if (ownAvail < entry.quantity) {
          return NextResponse.json(
            {
              error: `Kho riêng của bạn cho SKU ${v.sku} chỉ còn ${ownAvail} (bạn chọn ${entry.quantity})`,
            },
            { status: 409 }
          );
        }
        // Items pulled from Seller's private return warehouse cost 0 VND for product (only packing fee applies!)
        orderItemsData.push({
          variantId: v.id,
          sku: v.sku,
          productCode: v.product.code,
          productName: v.product.name,
          variantName: v.variantName,
          imageUrl: v.imageUrl || v.product.imageUrl,
          packUnit: v.packUnit,
          quantity: entry.quantity,
          unitPrice: 0,
          unitCost: 0,
          lineTotal: 0,
          stockSource: "PARTNER_RETURN_STOCK",
        });
      } else {
        if (!dropProductSet.has(v.product.id)) {
          return NextResponse.json(
            { error: `Sản phẩm "${v.product.name}" chưa nằm trong danh mục Drop của bạn` },
            { status: 400 }
          );
        }
        const available = Math.max(0, v.stockQty - buffer);
        if (available < entry.quantity) {
          return NextResponse.json(
            {
              error: `SKU ${v.sku} (${v.variantName}) chỉ còn ${available} khả dụng (bạn chọn ${entry.quantity})`,
            },
            { status: 409 }
          );
        }
        const tiers = parseTierPrices(v.tierPricesJson);
        const unitPrice = getEffectiveUnitPrice(v.wholesalePrice, tiers, entry.quantity);
        orderItemsData.push({
          variantId: v.id,
          sku: v.sku,
          productCode: v.product.code,
          productName: v.product.name,
          variantName: v.variantName,
          imageUrl: v.imageUrl || v.product.imageUrl,
          packUnit: v.packUnit,
          quantity: entry.quantity,
          unitPrice,
          unitCost: v.costPrice || 0,
          lineTotal: unitPrice * entry.quantity,
          stockSource: "MAIN_WAREHOUSE",
        });
      }
    }

    const orderCode = generateOrderCode();
    const externalOrderCode =
      externalOrderCodeInput || `DROP-${orderCode.slice(-8)}`;

    // Check duplicate externalOrderCode if partner entered one
    if (externalOrderCodeInput) {
      const dup = await prisma.order.findFirst({
        where: {
          dropshipPartnerId: partner.id,
          externalOrderCode: externalOrderCodeInput,
        },
        select: { orderCode: true },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Mã đơn sàn '${externalOrderCodeInput}' đã tồn tại (${dup.orderCode})` },
          { status: 409 }
        );
      }
    }

    // 3. Save shipping label to private R2 (auto-cleaned if transaction rolls back)
    const storageKey = buildShippingLabelStorageKey(orderCode, detected.ext);
    const cleanFileName = (file.name || `${orderCode}.${detected.ext}`)
      .replace(/[^\w.\-() ]+/g, "_")
      .slice(0, 120);
    await saveShippingLabel(storageKey, fileBuf, detected.mime);
    savedStorageKey = storageKey;

    const totalUnits = orderItemsData.reduce((s, i) => s + i.quantity, 0);
    const subtotal = orderItemsData.reduce((s, i) => s + i.lineTotal, 0);
    const packingFee = totalUnits * Math.max(0, partner.packingFeePerItem || 0);
    const totalAmount = subtotal + packingFee;

    const timeline = [
      {
        at: new Date().toISOString(),
        status: "PENDING",
        title: `Đơn Dropship từ cổng đối tác (${partner.name})`,
        note: `Đã đính kèm phiếu vận đơn: ${cleanFileName}${trackingCode ? ` · Mã vận đơn: ${trackingCode}` : ""}`,
        actor: `${user.fullName} (${partner.code})`,
      },
    ];

    // 4. Atomic transaction: credit limit + stock deduction + order + debt ledger
    const txResult = await prisma.$transaction(async (tx) => {
      const creditRows = await tx.$queryRaw<Array<{ debtBalance: number }>>`
        UPDATE "DropshipPartner"
        SET
          "debtBalance" = "debtBalance" + ${totalAmount},
          "totalOrderedAmount" = "totalOrderedAmount" + ${totalAmount},
          "updatedAt" = NOW()
        WHERE "id" = ${partner.id}
          AND "status" = 'ACTIVE'
          AND ("creditLimit" = 0 OR "debtBalance" + ${totalAmount} <= "creditLimit")
        RETURNING "debtBalance"
      `;
      if (creditRows.length === 0) {
        const cur = await tx.dropshipPartner.findUnique({
          where: { id: partner.id },
          select: { status: true, creditLimit: true, debtBalance: true },
        });
        if (!cur || cur.status !== "ACTIVE") {
          throw new PortalCreditError("Tài khoản đối tác đang bị tạm khóa");
        }
        throw new PortalCreditError(
          `Vượt hạn mức công nợ (${cur.creditLimit.toLocaleString("vi-VN")}đ). Vui lòng liên hệ Admin Zalo đối soát thanh toán.`
        );
      }
      const newDebtBalance = Number(creditRows[0].debtBalance);

      const updatedVariants: Array<{
        sku: string;
        productCode: string;
        stockQty: number;
        stockStatus: string;
        wholesalePrice: number;
      }> = [];

      for (const item of orderItemsData) {
        if (item.stockSource === "PARTNER_RETURN_STOCK") {
          const affectedOwn = await tx.$executeRaw`
            UPDATE "DropshipPartnerStock"
            SET "qty" = "qty" - ${item.quantity}, "updatedAt" = NOW()
            WHERE "partnerId" = ${partner.id}
              AND "variantId" = ${item.variantId}
              AND "qty" >= ${item.quantity}
          `;
          if (Number(affectedOwn) === 0) {
            throw new PortalStockError(
              `Kho riêng cho SKU ${item.sku} vừa thay đổi, không đủ số lượng yêu cầu`
            );
          }
          const afterOwn = await tx.dropshipPartnerStock.findUnique({
            where: {
              partnerId_variantId: {
                partnerId: partner.id,
                variantId: item.variantId,
              },
            },
            select: { qty: true },
          });
          await tx.dropshipPartnerStockLog.create({
            data: {
              partnerId: partner.id,
              variantId: item.variantId,
              sku: item.sku,
              productName: item.productName,
              variantName: item.variantName,
              type: "ORDER_OUT",
              qtyChange: -item.quantity,
              qtyAfter: afterOwn?.qty ?? 0,
              orderCode,
              note: `Xuất kho riêng (0đ) cho đơn ${orderCode}`,
              actorUserId: user.id,
            },
          });
          continue;
        }

        const minRequired = item.quantity + buffer;
        const affected = await tx.$executeRaw`
          UPDATE "ProductVariant"
          SET
            "stockQty" = "stockQty" - ${item.quantity},
            "stockStatus" = CASE
              WHEN "stockQty" - ${item.quantity} <= 0 THEN 'OUT_OF_STOCK'
              WHEN "stockQty" - ${item.quantity} < 10 THEN 'LOW_STOCK'
              ELSE 'IN_STOCK'
            END
          WHERE "id" = ${item.variantId}
            AND "isActive" = true
            AND "stockQty" >= ${minRequired}
        `;
        if (Number(affected) === 0) {
          throw new PortalStockError(
            `SKU ${item.sku} vừa thay đổi tồn kho, không đủ số lượng yêu cầu`
          );
        }
        const afterRow = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          select: { stockQty: true, stockStatus: true, wholesalePrice: true },
        });
        if (afterRow) {
          updatedVariants.push({
            sku: item.sku,
            productCode: item.productCode,
            stockQty: afterRow.stockQty,
            stockStatus: afterRow.stockStatus,
            wholesalePrice: afterRow.wholesalePrice,
          });
        }
      }

      const createdOrder = await tx.order.create({
        data: {
          orderCode,
          source: "DROPSHIP_API",
          dropshipPartnerId: partner.id,
          externalOrderCode,
          ownerAdminId: partner.ownerAdminId,
          ownerAdminTag: partner.ownerAdminTag,
          ownerAdminColor: partner.ownerAdminColor,
          status: "PENDING",
          paymentMethod: "COD",
          paymentStatus: "UNPAID",
          shippingMethod: "DELIVERY",
          shippingName: `Đơn Dropship (${partner.name}) — Xem phiếu PDF`,
          shippingPhone: partner.zaloPhone || user.phone,
          zaloPhone: partner.zaloPhone || user.phone,
          shippingAddress: "Xem thông tin người nhận trên phiếu vận đơn PDF đính kèm",
          blindShipping: true,
          carrierName: carrierName || "Phiếu vận đơn PDF",
          trackingCode,
          shippingLabelFileName: cleanFileName,
          shippingLabelStorageKey: storageKey,
          shippingLabelMimeType: detected.mime,
          note,
          subtotal,
          packingFee,
          discountAmount: 0,
          shippingFee: 0,
          depositAmount: 0,
          codAmount: totalAmount,
          totalAmount,
          timelineJson: JSON.stringify(timeline),
          items: {
            create: orderItemsData.map((i) => ({
              variantId: i.variantId,
              sku: i.sku,
              productName: i.productName,
              variantName: i.variantName,
              imageUrl: i.imageUrl,
              packUnit: i.packUnit,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              unitCost: i.unitCost,
              lineTotal: i.lineTotal,
              stockSource: i.stockSource,
            })),
          },
        },
      });

      // Record separate clear ledger entries: Product Cost (ORDER_CHARGE) & Packing Fee (PACKING_FEE)
      const balanceBeforePacking = newDebtBalance - packingFee;
      if (subtotal > 0) {
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: partner.id,
            orderId: createdOrder.id,
            type: "ORDER_CHARGE",
            amount: subtotal,
            balanceAfter: balanceBeforePacking,
            referenceCode: orderCode,
            note: `Tiền hàng đơn Dropship ${orderCode} (File vận đơn: ${cleanFileName})`,
            actorUserId: user.id,
          },
        });
      }
      if (packingFee > 0) {
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: partner.id,
            orderId: createdOrder.id,
            type: "PACKING_FEE",
            amount: packingFee,
            balanceAfter: newDebtBalance,
            referenceCode: orderCode,
            note: `Phí đóng gói & in đơn ${orderCode} (${totalUnits} SP × ${partner.packingFeePerItem.toLocaleString("vi-VN")}đ)`,
            actorUserId: user.id,
          },
        });
      }

      return { createdOrder, newDebtBalance, updatedVariants };
    });

    invalidateCatalogCache();
    const totalQty = orderItemsData.reduce((s, i) => s + i.quantity, 0);

    // 5. Instant Telegram notification to owning Admin + Inventory webhook broadcast
    after(async () => {
      await notifyNewOrderTelegram({
        orderCode: txResult.createdOrder.orderCode,
        customerName: trackingCode
          ? `Vận đơn: ${trackingCode} (📎 Có file PDF)`
          : `📎 Đã gửi file vận đơn: ${cleanFileName}`,
        shopName: `[DROPSHIP PORTAL] ${partner.name}`,
        phone: partner.zaloPhone || user.phone,
        totalAmount,
        itemCount: totalQty,
        ownerAdminId: partner.ownerAdminId,
        ownerAdminTag: partner.ownerAdminTag,
      }).catch(() => {});

      const lowStock = txResult.updatedVariants
        .filter((v) => v.stockQty < 10)
        .map((v) => ({
          sku: v.sku,
          productName:
            orderItemsData.find((x) => x.sku === v.sku)?.productName || v.sku,
          stockQty: v.stockQty,
        }));
      if (lowStock.length > 0) {
        await notifyLowStockTelegram(lowStock).catch(() => {});
      }

      await broadcastInventoryWebhook(txResult.updatedVariants);
    });

    const responsePayload = {
      ok: true,
      order: {
        id: txResult.createdOrder.id,
        orderCode: txResult.createdOrder.orderCode,
        externalOrderCode: txResult.createdOrder.externalOrderCode,
        totalAmount,
        debtBalanceAfter: txResult.newDebtBalance,
      },
    };

    if (idemKey) {
      await prisma.dropshipIdempotencyKey
        .create({
          data: {
            partnerId: partner.id,
            idempotencyKey: idemKey,
            requestHash: hashRequestPayload({
              items: orderItemsData.map((i) => ({
                variantId: i.variantId,
                quantity: i.quantity,
              })),
              externalOrderCode: externalOrderCodeInput,
            }),
            statusCode: 201,
            responseJson: JSON.stringify(responsePayload),
            orderId: txResult.createdOrder.id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        })
        .catch(() => {});
    }

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err) {
    // Cleanup orphaned shipping label PDF on R2 if DB transaction rolled back
    if (savedStorageKey) {
      await deleteShippingLabel(savedStorageKey).catch(() => {});
    }
    if (err instanceof PortalStockError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof PortalCreditError) {
      return NextResponse.json({ error: err.message }, { status: 402 });
    }
    console.error("POST /api/dropship/orders error:", err);
    return NextResponse.json(
      { error: "Không thể tạo đơn Dropship, vui lòng thử lại" },
      { status: 500 }
    );
  }
}
