import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { canAccessDropshipPartner } from "@/lib/dropship";
import {
  ALLOWED_VIDEO_MIMES,
  MAX_RETURN_VIDEO_BYTES,
  computeReturnVideoExpiry,
  createReturnVideoPresignedPut,
  deleteReturnVideo,
  getReturnVideoSignedUrl,
  readLocalReturnVideo,
  saveLocalReturnVideo,
} from "@/lib/return-video-storage";
import { invalidateCatalogCache } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const returnActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("GET_VIDEO_UPLOAD_URL"),
    contentType: z.string().min(3).max(80),
    fileSize: z.number().int().positive().max(MAX_RETURN_VIDEO_BYTES),
  }),
  z.object({
    action: z.literal("INSPECT_RETURN"),
    faultParty: z.enum(["SELLER_OR_CARRIER", "WAREHOUSE_FAULT"]),
    returnNote: z.string().trim().max(500).optional().default(""),
    videoStorageKey: z.string().trim().max(200).optional().default(""),
    videoFileName: z.string().trim().max(150).optional().default(""),
    videoMimeType: z.string().trim().max(80).optional().default(""),
    restockMainOnWarehouseFault: z.boolean().optional().default(true),
    items: z
      .array(
        z.object({
          orderItemId: z.string().min(1),
          goodQty: z.number().int().min(0),
          damagedQty: z.number().int().min(0),
          conditionNote: z.string().trim().max(200).optional().default(""),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("RESOLVE_DISPUTE"),
    resolutionNote: z.string().trim().min(2).max(400),
  }),
]);

/**
 * GET: Streams or redirects Admin to the return unboxing video.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("orders:view");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const order = await prisma.order.findFirst({
    where: { id, source: "DROPSHIP_API" },
    include: { dropshipPartner: { select: { ownerAdminId: true } } },
  });
  if (!order || !order.dropshipPartner) {
    return NextResponse.json({ error: "Không tìm thấy đơn Dropship" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, order.dropshipPartner)) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }
  if (!order.returnVideoStorageKey) {
    return NextResponse.json(
      { error: "Video mở hàng chưa có hoặc đã tự động hết hạn sau 15 ngày" },
      { status: 404 }
    );
  }

  const signedUrl = await getReturnVideoSignedUrl(
    order.returnVideoStorageKey,
    order.returnVideoFileName || `return-${order.orderCode}.mp4`
  );
  if (signedUrl) {
    return NextResponse.redirect(signedUrl, 302);
  }

  const localBuf = await readLocalReturnVideo(order.returnVideoStorageKey);
  if (!localBuf) {
    return NextResponse.json({ error: "Không tìm thấy file video" }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(localBuf), {
    status: 200,
    headers: {
      "Content-Type": order.returnVideoMimeType || "video/mp4",
      "Content-Disposition": `inline; filename="${(order.returnVideoFileName || "return.mp4").replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * PUT: Local dev fallback direct video upload when R2 env is not configured.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("orders:edit");
  if (auth.response) return auth.response;
  const { id } = await context.params;
  const storageKey = (new URL(request.url).searchParams.get("key") || "").trim();
  if (!storageKey) {
    return NextResponse.json({ error: "Thiếu key" }, { status: 400 });
  }
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_RETURN_VIDEO_BYTES) {
    return NextResponse.json({ error: "Dung lượng video không hợp lệ (<= 50MB)" }, { status: 400 });
  }
  await saveLocalReturnVideo(storageKey, buf);
  return NextResponse.json({ ok: true, id, storageKey });
}

/**
 * POST: Get presigned upload URL OR submit return inspection (fault attribution + private seller stock / refund).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("orders:edit");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = returnActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu kiểm hàng hoàn chưa hợp lệ" },
        { status: 400 }
      );
    }

    const order = await prisma.order.findFirst({
      where: { id, source: "DROPSHIP_API" },
      include: {
        items: true,
        dropshipPartner: true,
      },
    });
    if (!order || !order.dropshipPartner) {
      return NextResponse.json({ error: "Không tìm thấy đơn Dropship" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, order.dropshipPartner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền xử lý đơn thuộc nhánh Admin khác" },
        { status: 403 }
      );
    }

    const d = parsed.data;

    if (d.action === "GET_VIDEO_UPLOAD_URL") {
      const mime = d.contentType.toLowerCase();
      if (!ALLOWED_VIDEO_MIMES[mime]) {
        return NextResponse.json(
          { error: "Chỉ hỗ trợ video MP4, MOV hoặc WebM (tối đa 50MB)" },
          { status: 400 }
        );
      }
      const presigned = await createReturnVideoPresignedPut({
        orderCode: order.orderCode,
        contentType: mime,
      });
      return NextResponse.json({
        ok: true,
        mode: presigned.mode,
        storageKey: presigned.storageKey,
        uploadUrl:
          presigned.mode === "r2_presigned"
            ? presigned.uploadUrl
            : `/api/admin/dropship/orders/${order.id}/return?key=${encodeURIComponent(presigned.storageKey)}`,
        expiresAt: presigned.expiresAt.toISOString(),
      });
    }

    if (d.action === "RESOLVE_DISPUTE") {
      await prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: {
            returnDisputeStatus: "RESOLVED",
            returnNote: [order.returnNote, `Phản hồi kho: ${d.resolutionNote}`]
              .filter(Boolean)
              .join(" | ")
              .slice(0, 500),
          },
        });
        if (order.dropshipPartner?.loginUserId) {
          await tx.notification.create({
            data: {
              userId: order.dropshipPartner.loginUserId,
              type: "ORDER",
              title: `Admin đã phản hồi khiếu nại đơn hoàn ${order.orderCode}`,
              message: d.resolutionNote || "Khiếu nại của bạn đã được kho xử lý.",
              linkUrl: "/dropship",
            },
          });
        }
      });
      return NextResponse.json({ ok: true });
    }

    // INSPECT_RETURN
    if (order.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Không thể kiểm hàng hoàn cho đơn đã bị hủy" },
        { status: 409 }
      );
    }
    const itemMap = new Map(order.items.map((it) => [it.id, it]));
    const normalizedReturnItems: Array<{
      orderItemId: string;
      sku: string;
      variantId: string | null;
      productName: string;
      variantName: string;
      orderedQty: number;
      goodQty: number;
      damagedQty: number;
      conditionNote: string;
    }> = [];

    for (const row of d.items) {
      const oi = itemMap.get(row.orderItemId);
      if (!oi) continue;
      if (row.goodQty + row.damagedQty > oi.quantity) {
        return NextResponse.json(
          {
            error: `SKU ${oi.sku}: Tổng SL nguyên vẹn + hư hỏng (${row.goodQty + row.damagedQty}) vượt quá SL đã đặt (${oi.quantity})`,
          },
          { status: 400 }
        );
      }
      normalizedReturnItems.push({
        orderItemId: oi.id,
        sku: oi.sku,
        variantId: oi.variantId,
        productName: oi.productName,
        variantName: oi.variantName,
        orderedQty: oi.quantity,
        goodQty: row.goodQty,
        damagedQty: row.damagedQty,
        conditionNote: row.conditionNote,
      });
    }

    const wasAlreadyInspected = order.returnStatus === "RETURN_INSPECTED";
    const prevFault = order.returnFaultParty;
    let prevItems: Array<{ variantId?: string | null; goodQty?: number }> = [];
    if (wasAlreadyInspected) {
      try {
        const p = JSON.parse(order.returnItemsJson || "[]");
        if (Array.isArray(p)) prevItems = p;
      } catch {
        prevItems = [];
      }
    }

    const oldVideoKey = order.returnVideoStorageKey;
    const nextVideoKey = d.videoStorageKey || order.returnVideoStorageKey;
    const nextVideoFileName = d.videoFileName || order.returnVideoFileName;
    const nextVideoMime = d.videoMimeType || order.returnVideoMimeType;
    const nextVideoExpiresAt = d.videoStorageKey
      ? computeReturnVideoExpiry()
      : order.returnVideoExpiresAt;

    let timeline: Array<Record<string, unknown>> = [];
    try {
      const t = JSON.parse(order.timelineJson || "[]");
      if (Array.isArray(t)) timeline = t;
    } catch {
      timeline = [];
    }
    timeline.push({
      at: new Date().toISOString(),
      status: "RETURNED",
      title:
        d.faultParty === "WAREHOUSE_FAULT"
          ? "Kiểm hoàn: Lỗi do Kho (Hoàn 100% tiền hàng & phí đóng gói)"
          : "Kiểm hoàn: Không phải lỗi kho (Nhập Kho riêng seller, giữ phí đóng gói)",
      note: d.returnNote || "",
      actor: auth.user.fullName,
    });

    const txOk = await prisma.$transaction(async (tx) => {
      // Atomic optimistic lock on Order return state to prevent double-credit/double-refund on rapid double clicks
      const locked = await tx.order.updateMany({
        where: {
          id: order.id,
          status: { not: "CANCELLED" },
          returnStatus: wasAlreadyInspected
            ? "RETURN_INSPECTED"
            : { not: "RETURN_INSPECTED" },
          returnFaultParty: prevFault,
        },
        data: {
          status: "RETURNED",
          returnStatus: "RETURN_INSPECTED",
          returnFaultParty: d.faultParty,
          returnNote: d.returnNote,
          returnVideoStorageKey: nextVideoKey,
          returnVideoFileName: nextVideoFileName,
          returnVideoMimeType: nextVideoMime,
          returnVideoExpiresAt: nextVideoExpiresAt,
          returnInspectedAt: new Date(),
          returnInspectedById: auth.user.id,
          returnItemsJson: JSON.stringify(normalizedReturnItems),
          ...(order.returnDisputeStatus === "DISPUTED"
            ? { returnDisputeStatus: "RESOLVED" }
            : {}),
          timelineJson: JSON.stringify(timeline),
        },
      });
      if (locked.count === 0) {
        return false;
      }

      // Case 1: First-time inspection
      if (!wasAlreadyInspected) {
        if (d.faultParty === "SELLER_OR_CARRIER") {
          // Credit goodQty to Seller's Private Return Stock (DropshipPartnerStock); keep packingFee & product charge
          for (const ri of normalizedReturnItems) {
            if (!ri.variantId || ri.goodQty <= 0) continue;
            const stockRow = await tx.dropshipPartnerStock.upsert({
              where: {
                partnerId_variantId: {
                  partnerId: order.dropshipPartnerId!,
                  variantId: ri.variantId,
                },
              },
              update: { qty: { increment: ri.goodQty } },
              create: {
                partnerId: order.dropshipPartnerId!,
                variantId: ri.variantId,
                qty: ri.goodQty,
              },
            });
            await tx.dropshipPartnerStockLog.create({
              data: {
                partnerId: order.dropshipPartnerId!,
                variantId: ri.variantId,
                sku: ri.sku,
                productName: ri.productName,
                variantName: ri.variantName,
                type: "RETURN_IN",
                qtyChange: ri.goodQty,
                qtyAfter: stockRow.qty,
                orderId: order.id,
                orderCode: order.orderCode,
                note: d.returnNote || `Nhập kho riêng từ đơn hoàn ${order.orderCode}`,
                actorUserId: auth.user.id,
              },
            });
          }
        } else {
          // WAREHOUSE_FAULT: 100% refund of BOTH product subtotal AND packing fee
          const p = await tx.dropshipPartner.update({
            where: { id: order.dropshipPartnerId! },
            data: {
              debtBalance: { decrement: order.totalAmount },
              totalOrderedAmount: { decrement: order.totalAmount },
            },
            select: { debtBalance: true },
          });
          await tx.dropshipDebtLedger.create({
            data: {
              partnerId: order.dropshipPartnerId!,
              orderId: order.id,
              type: "ORDER_CANCEL_REFUND",
              amount: -order.totalAmount,
              balanceAfter: p.debtBalance,
              referenceCode: order.orderCode,
              note: `Hoàn 100% đơn hoàn ${order.orderCode} do Lỗi Kho (Tiền hàng ${order.subtotal.toLocaleString("vi-VN")}đ + Phí đóng gói ${order.packingFee.toLocaleString("vi-VN")}đ)`,
              actorUserId: auth.user.id,
            },
          });

          if (d.restockMainOnWarehouseFault) {
            for (const ri of normalizedReturnItems) {
              if (!ri.variantId || ri.goodQty <= 0) continue;
              await tx.$executeRaw`
                UPDATE "ProductVariant"
                SET
                  "stockQty" = "stockQty" + ${ri.goodQty},
                  "stockStatus" = CASE
                    WHEN "stockQty" + ${ri.goodQty} <= 0 THEN 'OUT_OF_STOCK'
                    WHEN "stockQty" + ${ri.goodQty} < 10 THEN 'LOW_STOCK'
                    ELSE 'IN_STOCK'
                  END
                WHERE "id" = ${ri.variantId}
              `;
            }
          }
        }
      } else if (
        prevFault === "SELLER_OR_CARRIER" &&
        d.faultParty === "WAREHOUSE_FAULT"
      ) {
        // Admin accepted seller's dispute and flipped verdict to WAREHOUSE_FAULT:
        // Deduct previously credited partner stock (clamped at 0) & refund 100% debt
        for (const oldItem of prevItems) {
          if (!oldItem.variantId || !oldItem.goodQty || oldItem.goodQty <= 0) continue;
          await tx.$executeRaw`
            UPDATE "DropshipPartnerStock"
            SET "qty" = GREATEST(0, "qty" - ${oldItem.goodQty}), "updatedAt" = NOW()
            WHERE "partnerId" = ${order.dropshipPartnerId!}
              AND "variantId" = ${oldItem.variantId}
          `;
          const afterOwn = await tx.dropshipPartnerStock.findUnique({
            where: {
              partnerId_variantId: {
                partnerId: order.dropshipPartnerId!,
                variantId: oldItem.variantId,
              },
            },
            select: { qty: true },
          });
          const matchOi = order.items.find((x) => x.variantId === oldItem.variantId);
          await tx.dropshipPartnerStockLog.create({
            data: {
              partnerId: order.dropshipPartnerId!,
              variantId: oldItem.variantId,
              sku: matchOi?.sku || "",
              productName: matchOi?.productName || "Sản phẩm",
              variantName: matchOi?.variantName || "",
              type: "DISPUTE_REVERSAL",
              qtyChange: -oldItem.goodQty,
              qtyAfter: afterOwn?.qty ?? 0,
              orderId: order.id,
              orderCode: order.orderCode,
              note: `Chấp nhận khiếu nại lỗi kho đơn ${order.orderCode} — thu hồi tồn kho riêng & hoàn 100% công nợ`,
              actorUserId: auth.user.id,
            },
          });
        }
        const p = await tx.dropshipPartner.update({
          where: { id: order.dropshipPartnerId! },
          data: {
            debtBalance: { decrement: order.totalAmount },
            totalOrderedAmount: { decrement: order.totalAmount },
          },
          select: { debtBalance: true },
        });
        await tx.dropshipDebtLedger.create({
          data: {
            partnerId: order.dropshipPartnerId!,
            orderId: order.id,
            type: "ORDER_CANCEL_REFUND",
            amount: -order.totalAmount,
            balanceAfter: p.debtBalance,
            referenceCode: order.orderCode,
            note: `Chấp nhận khiếu nại đơn hoàn ${order.orderCode} → Lỗi Kho (Hoàn 100% tiền hàng & phí đóng gói)`,
            actorUserId: auth.user.id,
          },
        });
      }

      if (order.dropshipPartner?.loginUserId) {
        const videoNotice = nextVideoKey ? " (có kèm Video mở hàng 15 ngày)" : "";
        await tx.notification.create({
          data: {
            userId: order.dropshipPartner.loginUserId,
            type: "ORDER",
            title:
              d.faultParty === "WAREHOUSE_FAULT"
                ? `Đơn hoàn ${order.orderCode}: Xác nhận Lỗi Kho — Hoàn 100% công nợ`
                : `Đơn hoàn ${order.orderCode}: Đã kiểm hàng & nhập Kho riêng${videoNotice}`,
            message:
              d.returnNote ||
              (d.faultParty === "WAREHOUSE_FAULT"
                ? `Đã hoàn ${order.totalAmount.toLocaleString("vi-VN")}đ vào sổ công nợ.`
                : "Sản phẩm nguyên vẹn đã vào Kho riêng (xuất lại 0đ tiền hàng)."),
            linkUrl: "/dropship",
          },
        });
      }
      return true;
    });

    if (!txOk) {
      return NextResponse.json(
        { error: "Đơn hoàn vừa được xác nhận bởi thao tác khác, vui lòng tải lại" },
        { status: 409 }
      );
    }

    if (oldVideoKey && d.videoStorageKey && oldVideoKey !== d.videoStorageKey) {
      await deleteReturnVideo(oldVideoKey).catch(() => {});
    }
    invalidateCatalogCache();

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/admin/dropship/orders/[id]/return error:", err);
    return NextResponse.json(
      { error: "Không thể lưu kết quả kiểm hàng hoàn" },
      { status: 500 }
    );
  }
}
