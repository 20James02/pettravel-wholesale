import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import {
  canAccessDropshipPartner,
  getEffectiveAdminOwnerId,
} from "@/lib/dropship";

export const dynamic = "force-dynamic";

const createMappingSchema = z.object({
  partnerId: z.string().min(1),
  platform: z
    .enum(["ALL", "pancake", "nhanh", "shopify", "tiktok", "shopee"])
    .default("ALL"),
  externalSku: z.string().trim().min(1, "Nhập mã SKU của đối tác").max(80),
  lyepetSku: z.string().trim().min(1, "Nhập mã SKU kho LyePet").max(80),
});

export async function GET(request: Request) {
  const auth = await requireAdminPermission("customers:manage");
  if (auth.response) return auth.response;

  const partnerId = (new URL(request.url).searchParams.get("partnerId") || "").trim();
  const ownerAdminId = getEffectiveAdminOwnerId(auth.user);

  const mappings = await prisma.dropshipSkuMapping.findMany({
    where: {
      ...(partnerId ? { partnerId } : {}),
      ...(ownerAdminId ? { partner: { ownerAdminId } } : {}),
    },
    include: {
      partner: { select: { code: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ mappings });
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("customers:manage");
    if (auth.response) return auth.response;

    const body = await request.json().catch(() => null);
    const parsed = createMappingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Thông tin Map SKU chưa hợp lệ" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const partner = await prisma.dropshipPartner.findUnique({
      where: { id: d.partnerId },
    });
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác" }, { status: 404 });
    }
    if (!canAccessDropshipPartner(auth.user, partner)) {
      return NextResponse.json({ error: "Không có quyền truy cập đối tác này" }, { status: 403 });
    }

    const cleanExternal = d.externalSku.toUpperCase();
    const cleanLyepet = d.lyepetSku.toUpperCase();

    // Verify LyePet SKU actually exists in catalog
    const variant = await prisma.productVariant.findFirst({
      where: { sku: { equals: cleanLyepet, mode: "insensitive" } },
      select: { sku: true, variantName: true },
    });
    if (!variant) {
      return NextResponse.json(
        { error: `Mã SKU kho LyePet '${cleanLyepet}' không tồn tại trong danh mục sản phẩm` },
        { status: 400 }
      );
    }

    const created = await prisma.dropshipSkuMapping.upsert({
      where: {
        partnerId_platform_externalSku: {
          partnerId: partner.id,
          platform: d.platform,
          externalSku: cleanExternal,
        },
      },
      update: { lyepetSku: variant.sku },
      create: {
        partnerId: partner.id,
        platform: d.platform,
        externalSku: cleanExternal,
        lyepetSku: variant.sku,
      },
      include: { partner: { select: { code: true, name: true } } },
    });

    return NextResponse.json({ ok: true, mapping: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/dropship/sku-mappings error:", err);
    return NextResponse.json(
      { error: "Không thể lưu Map SKU" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdminPermission("customers:manage");
  if (auth.response) return auth.response;

  const id = (new URL(request.url).searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Thiếu ID" }, { status: 400 });
  }

  const existing = await prisma.dropshipSkuMapping.findUnique({
    where: { id },
    include: { partner: { select: { ownerAdminId: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy bản ghi Map SKU" }, { status: 404 });
  }
  if (!canAccessDropshipPartner(auth.user, existing.partner)) {
    return NextResponse.json({ error: "Không có quyền xóa" }, { status: 403 });
  }

  await prisma.dropshipSkuMapping.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
