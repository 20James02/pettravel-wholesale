import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  authenticateDropshipRequest,
  buildDropshipError,
  buildDropshipResponse,
  isSafeExternalHttpsUrl,
  logDropshipApiCall,
} from "@/lib/dropship";
import {
  MAX_SHIPPING_LABEL_BYTES,
  buildShippingLabelStorageKey,
  deleteShippingLabel,
  detectShippingLabelFile,
  saveShippingLabel,
} from "@/lib/shipping-label-storage";

export const dynamic = "force-dynamic";

const jsonLabelSchema = z.object({
  shippingLabelUrl: z.string().trim().max(1000).optional(),
  trackingCode: z.string().trim().max(100).optional(),
  carrierName: z.string().trim().max(80).optional(),
});

/**
 * Allows a Dropship partner to attach a shipping label file (PDF/PNG/JPG/WebP via multipart/form-data)
 * OR a safe HTTPS shippingLabelUrl + trackingCode/carrierName to an existing Dropship order.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const endpoint = "/api/v1/dropship/orders/[code]/shipping-label";
  const auth = await authenticateDropshipRequest(request, "orders:write", endpoint);
  if (auth.response) return auth.response;
  const { ctx } = auth;

  try {
    const cleanCode = decodeURIComponent(code).trim();
    const order = await prisma.order.findFirst({
      where: {
        dropshipPartnerId: ctx.partner.id,
        source: "DROPSHIP_API",
        OR: [{ orderCode: cleanCode }, { externalOrderCode: cleanCode }],
      },
    });

    if (!order) {
      return buildDropshipError(
        "ORDER_NOT_FOUND",
        `Không tìm thấy đơn hàng '${cleanCode}'`,
        404,
        undefined,
        ctx.rateHeaders
      );
    }

    if (order.status === "CANCELLED" || order.status === "COMPLETED") {
      return buildDropshipError(
        "ORDER_CLOSED",
        `Không thể cập nhật phiếu vận đơn cho đơn đang ở trạng thái ${order.status}`,
        409,
        undefined,
        ctx.rateHeaders
      );
    }

    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    let trackingCode = order.trackingCode;
    let carrierName = order.carrierName;
    let shippingLabelUrl = order.shippingLabelUrl;
    let shippingLabelFileName = order.shippingLabelFileName;
    let shippingLabelStorageKey = order.shippingLabelStorageKey;
    let shippingLabelMimeType = order.shippingLabelMimeType;
    const oldStorageKey = order.shippingLabelStorageKey;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const rawTracking = String(formData.get("trackingCode") || "").trim();
      const rawCarrier = String(formData.get("carrierName") || "").trim();
      if (rawTracking) trackingCode = rawTracking.slice(0, 100);
      if (rawCarrier) carrierName = rawCarrier.slice(0, 80);

      if (!file || !(file instanceof File)) {
        return buildDropshipError(
          "MISSING_FILE",
          "Vui lòng gửi file phiếu vận đơn trong trường 'file' (PDF, PNG, JPG hoặc WebP, tối đa 5MB)",
          400,
          undefined,
          ctx.rateHeaders
        );
      }
      if (file.size <= 0 || file.size > MAX_SHIPPING_LABEL_BYTES) {
        return buildDropshipError(
          "FILE_TOO_LARGE",
          "File phiếu vận đơn không được vượt quá 5MB",
          400,
          undefined,
          ctx.rateHeaders
        );
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const detected = detectShippingLabelFile(buf);
      if (!detected) {
        return buildDropshipError(
          "INVALID_FILE_TYPE",
          "File không hợp lệ. Chỉ chấp nhận PDF, PNG, JPG hoặc WebP thực tế.",
          400,
          undefined,
          ctx.rateHeaders
        );
      }

      const newKey = buildShippingLabelStorageKey(order.orderCode, detected.ext);
      await saveShippingLabel(newKey, buf, detected.mime);

      shippingLabelStorageKey = newKey;
      shippingLabelMimeType = detected.mime;
      shippingLabelFileName = (file.name || `${order.orderCode}.${detected.ext}`)
        .replace(/[^\w.\-() ]+/g, "_")
        .slice(0, 120);
      shippingLabelUrl = ""; // Prefer privately stored file
    } else {
      const body = await request.json().catch(() => null);
      const parsed = jsonLabelSchema.safeParse(body);
      if (!parsed.success) {
        return buildDropshipError(
          "INVALID_PAYLOAD",
          "Dữ liệu phiếu vận đơn không hợp lệ",
          400,
          undefined,
          ctx.rateHeaders
        );
      }
      if (parsed.data.shippingLabelUrl) {
        if (!isSafeExternalHttpsUrl(parsed.data.shippingLabelUrl)) {
          return buildDropshipError(
            "INVALID_LABEL_URL",
            "shippingLabelUrl phải là đường dẫn HTTPS công khai hợp lệ",
            400,
            undefined,
            ctx.rateHeaders
          );
        }
        shippingLabelUrl = parsed.data.shippingLabelUrl;
        shippingLabelStorageKey = "";
        shippingLabelFileName = "";
        shippingLabelMimeType = "";
      }
      if (parsed.data.trackingCode !== undefined) {
        trackingCode = parsed.data.trackingCode;
      }
      if (parsed.data.carrierName !== undefined) {
        carrierName = parsed.data.carrierName;
      }
    }

    await prisma.order.update({
      where: { id: order.id },
      data: {
        trackingCode,
        carrierName,
        shippingLabelUrl,
        shippingLabelFileName,
        shippingLabelStorageKey,
        shippingLabelMimeType,
      },
    });

    if (oldStorageKey && oldStorageKey !== shippingLabelStorageKey) {
      await deleteShippingLabel(oldStorageKey);
    }

    after(() =>
      logDropshipApiCall({
        partnerId: ctx.partner.id,
        apiKeyId: ctx.apiKey.id,
        method: "POST",
        endpoint,
        statusCode: 200,
        durationMs: Date.now() - ctx.startedAt,
        ipAddress: ctx.ipAddress,
        meta: {
          orderCode: order.orderCode,
          trackingCode,
          uploadedFile: Boolean(shippingLabelStorageKey),
        },
      })
    );

    return buildDropshipResponse(
      {
        orderCode: order.orderCode,
        externalOrderCode: order.externalOrderCode,
        carrierName,
        trackingCode,
        hasShippingLabel: Boolean(shippingLabelStorageKey || shippingLabelUrl),
        shippingLabelFileName: shippingLabelFileName || null,
      },
      200,
      ctx.rateHeaders
    );
  } catch (err) {
    console.error("POST /api/v1/dropship/orders/[code]/shipping-label error:", err);
    return buildDropshipError(
      "INTERNAL_ERROR",
      "Không thể lưu file phiếu vận đơn",
      500,
      undefined,
      ctx.rateHeaders
    );
  }
}
