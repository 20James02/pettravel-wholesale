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
  stockDelta: z.number().int().min(-100_000).max(100_000).optional(),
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

    const { tierPrices, stockDelta, ...rest } = parsed.data;
    const data: Record<string, unknown> = { ...rest };

    if (tierPrices !== undefined) {
      const sorted = [...tierPrices].sort((a, b) => a.minQty - b.minQty);
      data.tierPricesJson = JSON.stringify(sorted);
    }

    let updated;
    if (stockDelta !== undefined && rest.stockQty === undefined) {
      // Atomic relative stock adjustment so concurrent order deductions are never clobbered
      updated = await prisma.$transaction(async (tx) => {
        if (stockDelta > 0) {
          await tx.productVariant.update({
            where: { id },
            data: { stockQty: { increment: stockDelta } },
          });
        } else if (stockDelta < 0) {
          const dec = Math.abs(stockDelta);
          const decRes = await tx.productVariant.updateMany({
            where: { id, stockQty: { gte: dec } },
            data: { stockQty: { decrement: dec } },
          });
          if (decRes.count === 0) {
            await tx.productVariant.update({
              where: { id },
              data: { stockQty: 0 },
            });
          }
        }
        const current = await tx.productVariant.findUniqueOrThrow({
          where: { id },
          select: { stockQty: true, stockStatus: true },
        });
        const nextStatus =
          rest.stockStatus === "INCOMING" || current.stockStatus === "INCOMING"
            ? "INCOMING"
            : current.stockQty <= 0
              ? "OUT_OF_STOCK"
              : current.stockQty <= 10
                ? "LOW_STOCK"
                : "IN_STOCK";
        return tx.productVariant.update({
          where: { id },
          data: { ...data, stockStatus: nextStatus },
        });
      });
    } else {
      if (rest.stockQty !== undefined) {
        if (rest.stockStatus === "INCOMING") {
          data.stockStatus = "INCOMING";
        } else if (rest.stockQty <= 0) {
          data.stockStatus = "OUT_OF_STOCK";
        } else if (rest.stockQty <= 10) {
          data.stockStatus = "LOW_STOCK";
        } else if (
          !rest.stockStatus ||
          rest.stockStatus === "OUT_OF_STOCK" ||
          rest.stockStatus === "LOW_STOCK"
        ) {
          data.stockStatus = "IN_STOCK";
        }
      }

      updated = await prisma.productVariant.update({
        where: { id },
        data,
      });
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_UPDATED_VARIANT",
      ipAddress,
      userAgent,
      metadata: {
        sku: updated.sku,
        wholesalePrice: rest.wholesalePrice,
        stockQty: updated.stockQty,
        stockDelta,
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
