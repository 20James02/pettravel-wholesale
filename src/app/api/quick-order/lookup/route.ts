import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizeOrderQuantity, parseTierPrices } from "@/lib/text";
import type { QuickLookupMatch } from "@/types/wholesale";

const lookupSchema = z.object({
  lines: z
    .array(
      z.object({
        sku: z.string().min(1),
        qty: z.number().int().positive(),
      })
    )
    .max(200),
});

export async function POST(request: Request) {
  try {
    const auth = await requireActiveUser();
    if (auth.response) return auth.response;
    const user = auth.user;

    const rl = checkRateLimit(`quick-lookup:${user.id}`, 30, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Thao tác tra cứu quá nhanh, vui lòng thử lại sau giây lát" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = lookupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu mã SKU / số lượng không hợp lệ" },
        { status: 400 }
      );
    }

    const skuInputs = parsed.data.lines.map((l) => l.sku.trim().toUpperCase());
    const variants = await prisma.productVariant.findMany({
      where: {
        isActive: true,
        sku: { in: skuInputs },
      },
      include: {
        product: true,
      },
    });

    const variantMap = new Map(variants.map((v) => [v.sku.toUpperCase(), v]));

    const results: QuickLookupMatch[] = parsed.data.lines.map((line, index) => {
      const cleanSku = line.sku.trim().toUpperCase();
      const found = variantMap.get(cleanSku);

      if (!found || !found.product.isActive) {
        return {
          inputLine: index + 1,
          rawSku: line.sku,
          requestedQty: line.qty,
          normalizedQty: 0,
          status: "NOT_FOUND",
          message: "Không tìm thấy mã SKU trong hệ thống",
        };
      }

      const normalizedQty = normalizeOrderQuantity(line.qty, found.moq, found.packSize);
      const variantPayload = {
        id: found.id,
        productId: found.productId,
        productName: found.product.name,
        variantName: found.variantName,
        sku: found.sku,
        imageUrl: found.imageUrl || found.product.imageUrl,
        packUnit: found.packUnit,
        packSize: found.packSize,
        moq: found.moq,
        wholesalePrice: found.wholesalePrice,
        tierPrices: parseTierPrices(found.tierPricesJson),
        stockQty: found.stockQty,
      };

      if (found.stockQty <= 0 || found.stockStatus === "OUT_OF_STOCK") {
        return {
          inputLine: index + 1,
          rawSku: line.sku,
          requestedQty: line.qty,
          normalizedQty,
          status: "OUT_OF_STOCK",
          message: "Sản phẩm tạm hết hàng",
          variant: variantPayload,
        };
      }

      if (normalizedQty > found.stockQty) {
        return {
          inputLine: index + 1,
          rawSku: line.sku,
          requestedQty: line.qty,
          normalizedQty: found.stockQty,
          status: "EXCEEDS_STOCK",
          message: `Kho chỉ còn ${found.stockQty} ${found.packUnit}`,
          variant: variantPayload,
        };
      }

      return {
        inputLine: index + 1,
        rawSku: line.sku,
        requestedQty: line.qty,
        normalizedQty,
        status: "OK",
        message:
          normalizedQty !== line.qty
            ? `Đã làm tròn theo MOQ (${found.moq}) / bội số (${found.packSize})`
            : undefined,
        variant: variantPayload,
      };
    });

    return NextResponse.json({ results });
  } catch (err) {
    console.error("Quick order lookup error:", err);
    return NextResponse.json({ error: "Lỗi đối chiếu mã SKU" }, { status: 500 });
  }
}
