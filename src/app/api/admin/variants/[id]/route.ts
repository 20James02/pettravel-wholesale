import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { getClientMeta, isSafeMediaUrl } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

const updateVariantSchema = z.object({
  wholesalePrice: z.number().int().positive().optional(),
  costPrice: z.number().int().min(0).max(500_000_000).optional(),
  stockQty: z.number().int().min(0).optional(),
  moq: z.number().int().positive().optional(),
  packSize: z.number().int().positive().optional(),
  packUnit: z.string().trim().min(1).max(30).optional(),
  color: z.string().trim().max(60).optional(),
  size: z.string().trim().max(60).optional(),
  dimensions: z.string().trim().max(120).optional(),
  imageUrl: z.string().max(500).optional(),
  stockStatus: z
    .enum(["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "INCOMING"])
    .optional(),
  tierPrices: z
    .array(
      z.object({
        minQty: z.number().int().positive(),
        price: z.number().int().positive(),
      })
    )
    .max(10)
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateVariantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.imageUrl !== undefined && !isSafeMediaUrl(parsed.data.imageUrl)) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh biến thể không hợp lệ" },
        { status: 400 }
      );
    }

    if (parsed.data.costPrice !== undefined && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên (Chủ kho) mới được sửa giá vốn" },
        { status: 403 }
      );
    }

    const { tierPrices, ...rest } = parsed.data;
    const data: Record<string, unknown> = { ...rest };

    if (rest.stockQty !== undefined) {
      if (rest.stockStatus === "INCOMING") {
        data.stockStatus = "INCOMING";
      } else if (rest.stockQty <= 0) {
        data.stockStatus = "OUT_OF_STOCK";
      } else if (rest.stockQty <= 10) {
        data.stockStatus = "LOW_STOCK";
      } else if (!rest.stockStatus || rest.stockStatus === "OUT_OF_STOCK" || rest.stockStatus === "LOW_STOCK") {
        data.stockStatus = "IN_STOCK";
      }
    }

    if (tierPrices !== undefined) {
      const sorted = [...tierPrices].sort((a, b) => a.minQty - b.minQty);
      data.tierPricesJson = JSON.stringify(sorted);
    }

    const updated = await prisma.productVariant.update({
      where: { id },
      data,
    });

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_UPDATED_VARIANT",
      ipAddress,
      userAgent,
      metadata: {
        sku: updated.sku,
        wholesalePrice: rest.wholesalePrice,
        stockQty: rest.stockQty,
        costUpdated: rest.costPrice !== undefined,
      },
    });

    revalidatePath("/", "layout");
    const safeVariant =
      auth.user.role === "ADMIN"
        ? updated
        : { ...updated, costPrice: 0 };
    return NextResponse.json({ variant: safeVariant });
  } catch (err) {
    console.error("PATCH /api/admin/variants/[id] error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật sản phẩm" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const { id } = await context.params;
    const usedCount = await prisma.orderItem.count({
      where: { variantId: id },
    });

    if (usedCount === 0) {
      await prisma.productVariant.delete({ where: { id } });
    } else {
      await prisma.productVariant.update({
        where: { id },
        data: { isActive: false },
      });
    }

    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/variants/[id] error:", err);
    return NextResponse.json(
      { error: "Không thể xóa phân loại" },
      { status: 500 }
    );
  }
}
