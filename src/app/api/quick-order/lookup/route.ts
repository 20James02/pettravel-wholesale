import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizeOrderQuantity, parseTierPrices } from "@/lib/text";
import type { QuickLookupMatch } from "@/types/wholesale";
import { getServerLocale } from "@/lib/i18n/server-locale";
import { localizeLineItems } from "@/lib/i18n/translator";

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

    const locale = await getServerLocale();
    const isVi = locale === "vi";

    const rawVariantsForI18n = variants.map((v) => ({
      id: v.id,
      productName: v.product.name,
      variantName: v.variantName,
      packUnit: v.packUnit,
    }));
    const localizedVariantsList = !isVi
      ? await localizeLineItems(rawVariantsForI18n, locale)
      : rawVariantsForI18n;
    const i18nMap = new Map(localizedVariantsList.map((x) => [x.id, x]));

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
          message: isVi ? "Không tìm thấy mã SKU trong hệ thống" : "SKU not found",
        };
      }

      const locInfo = i18nMap.get(found.id);
      const tProductName = locInfo?.productName || found.product.name;
      const tVariantName = locInfo?.variantName || found.variantName;
      const tPackUnit = locInfo?.packUnit || found.packUnit;

      const normalizedQty = normalizeOrderQuantity(line.qty, found.moq, found.packSize);
      const variantPayload = {
        id: found.id,
        productId: found.productId,
        productName: tProductName,
        variantName: tVariantName,
        sku: found.sku,
        imageUrl: found.imageUrl || found.product.imageUrl,
        packUnit: tPackUnit,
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
          message: isVi ? "Sản phẩm tạm hết hàng" : "Out of stock",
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
          message: isVi
            ? `Kho chỉ còn ${found.stockQty} ${tPackUnit}`
            : `Only ${found.stockQty} ${tPackUnit} left in stock`,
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
            ? isVi
              ? `Đã làm tròn theo MOQ (${found.moq}) / bội số (${found.packSize})`
              : `Rounded to MOQ (${found.moq}) / pack (${found.packSize})`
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
