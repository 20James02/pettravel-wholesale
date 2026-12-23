import { after, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";
import { invalidateCatalogCache } from "@/lib/catalog";
import { broadcastInventoryWebhook } from "@/lib/dropship";

export const maxDuration = 60;

const bulkSchema = z.object({
  operation: z.enum([
    "adjust_price_percent",
    "adjust_price_fixed",
    "set_stock",
    "adjust_stock_delta",
    "set_cost_price",
  ]),
  value: z.number().finite(),
  categoryId: z.string().trim().optional(),
  variantIds: z.array(z.string().trim().min(1)).max(1000).optional(),
  roundToThousand: z.boolean().optional().default(true),
});

function resolveStockStatus(qty: number): string {
  if (qty <= 0) return "OUT_OF_STOCK";
  if (qty <= 10) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const body = await request.json();
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tham số cập nhật hàng loạt chưa hợp lệ" },
        { status: 400 }
      );
    }

    const { operation, value, categoryId, variantIds, roundToThousand } =
      parsed.data;

    // Strictly restrict costPrice mutations to ADMIN (Chủ kho)
    if (operation === "set_cost_price" && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên (Chủ kho) mới được cập nhật giá vốn" },
        { status: 403 }
      );
    }

    if (!categoryId && (!variantIds || variantIds.length === 0)) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 danh mục hoặc danh sách SKU" },
        { status: 400 }
      );
    }

    // Strict sanity bounds prevent INT4 overflow or catastrophic accidental edits
    if (operation === "adjust_price_percent" && (value < -80 || value > 200)) {
      return NextResponse.json(
        { error: "Phần trăm điều chỉnh giá phải nằm trong khoảng -80% đến +200%" },
        { status: 400 }
      );
    }
    if (
      operation === "adjust_price_fixed" &&
      (value < -50_000_000 || value > 50_000_000)
    ) {
      return NextResponse.json(
        { error: "Mức cộng/trừ giá cố định phải trong khoảng ±50.000.000đ" },
        { status: 400 }
      );
    }
    if (
      operation === "adjust_stock_delta" &&
      (value < -100_000 || value > 100_000)
    ) {
      return NextResponse.json(
        { error: "Mức cộng/trừ tồn kho phải trong khoảng ±100.000" },
        { status: 400 }
      );
    }
    if (
      (operation === "set_stock" || operation === "set_cost_price") &&
      (value < 0 || value > 500_000_000)
    ) {
      return NextResponse.json(
        { error: "Giá trị không hợp lệ (không được âm)" },
        { status: 400 }
      );
    }

    const hasVariantFilter = Boolean(variantIds && variantIds.length > 0);
    const hasCategoryFilter = Boolean(categoryId && categoryId !== "ALL");

    let updatedCount = 0;

    if (operation === "set_stock" || operation === "set_cost_price") {
      const whereClause: Prisma.ProductVariantWhereInput = { isActive: true };
      if (hasVariantFilter) {
        whereClause.id = { in: variantIds };
      } else if (hasCategoryFilter) {
        whereClause.product = { categoryId };
      }
      const data: Prisma.ProductVariantUpdateManyMutationInput =
        operation === "set_stock"
          ? {
              stockQty: Math.max(0, Math.round(value)),
              stockStatus: resolveStockStatus(Math.max(0, Math.round(value))),
            }
          : { costPrice: Math.max(0, Math.round(value)) };
      const res = await prisma.productVariant.updateMany({
        where: whereClause,
        data,
      });
      updatedCount = res.count;
    } else {
      // Single atomic parameterized SQL statement: <50ms & immune to lost-update races!
      const filterSql = hasVariantFilter
        ? Prisma.sql`pv."id" IN (${Prisma.join(variantIds!)})`
        : hasCategoryFilter
          ? Prisma.sql`EXISTS (SELECT 1 FROM "Product" p WHERE p."id" = pv."productId" AND p."categoryId" = ${categoryId})`
          : Prisma.sql`TRUE`;

      if (operation === "adjust_stock_delta") {
        const delta = Math.round(value);
        updatedCount = await prisma.$executeRaw`
          UPDATE "ProductVariant" AS pv
          SET
            "stockQty" = GREATEST(0, pv."stockQty" + ${delta}),
            "stockStatus" = CASE
              WHEN GREATEST(0, pv."stockQty" + ${delta}) <= 0 THEN 'OUT_OF_STOCK'
              WHEN GREATEST(0, pv."stockQty" + ${delta}) <= 10 THEN 'LOW_STOCK'
              ELSE 'IN_STOCK'
            END
          WHERE pv."isActive" = true AND ${filterSql}
        `;
      } else if (operation === "adjust_price_fixed") {
        const delta = Math.round(value);
        updatedCount = await prisma.$executeRaw`
          UPDATE "ProductVariant" AS pv
          SET "wholesalePrice" = GREATEST(1000, LEAST(500000000, pv."wholesalePrice" + ${delta}))
          WHERE pv."isActive" = true AND ${filterSql}
        `;
      } else if (operation === "adjust_price_percent") {
        const factor = 1 + value / 100;
        if (roundToThousand) {
          updatedCount = await prisma.$executeRaw`
            UPDATE "ProductVariant" AS pv
            SET "wholesalePrice" = GREATEST(1000, LEAST(500000000, (ROUND((pv."wholesalePrice" * ${factor}) / 1000.0) * 1000)::int))
            WHERE pv."isActive" = true AND ${filterSql}
          `;
        } else {
          updatedCount = await prisma.$executeRaw`
            UPDATE "ProductVariant" AS pv
            SET "wholesalePrice" = GREATEST(1000, LEAST(500000000, ROUND(pv."wholesalePrice" * ${factor})::int))
            WHERE pv."isActive" = true AND ${filterSql}
          `;
        }
      }
    }

    if (updatedCount === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy phân loại nào phù hợp" },
        { status: 404 }
      );
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_BULK_INVENTORY_UPDATE",
      ipAddress,
      userAgent,
      metadata: {
        operation,
        value,
        categoryId: categoryId || null,
        updatedCount,
      },
    });

    invalidateCatalogCache();
    revalidatePath("/", "layout");

    if (
      (operation === "set_stock" || operation === "adjust_stock_delta") &&
      hasVariantFilter &&
      variantIds &&
      variantIds.length > 0
    ) {
      const targetIds = [...variantIds];
      after(async () => {
        const updatedVars = await prisma.productVariant.findMany({
          where: { id: { in: targetIds } },
          select: {
            sku: true,
            stockQty: true,
            stockStatus: true,
            wholesalePrice: true,
            product: { select: { code: true } },
          },
        });
        await broadcastInventoryWebhook(
          updatedVars.map((v) => ({
            sku: v.sku,
            productCode: v.product.code,
            stockQty: v.stockQty,
            stockStatus: v.stockStatus,
            wholesalePrice: v.wholesalePrice,
          }))
        );
      });
    }

    return NextResponse.json({ ok: true, updatedCount });
  } catch (err) {
    console.error("POST /api/admin/inventory/bulk error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật hàng loạt" },
      { status: 500 }
    );
  }
}
