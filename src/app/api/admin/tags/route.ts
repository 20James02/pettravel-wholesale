import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { normalizeVietnamese } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { prewarmAllLocales } from "@/lib/i18n/translator";

const TAG_COLORS = [
  "teal",
  "emerald",
  "amber",
  "rose",
  "blue",
  "violet",
  "slate",
] as const;

const createTagSchema = z.object({
  name: z.string().trim().min(1).max(60),
  slug: z.string().trim().max(60).optional(),
  color: z.enum(TAG_COLORS).optional().default("teal"),
  sortOrder: z.number().int().min(0).max(999).optional().default(10),
});

const updateTagSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60).optional(),
  color: z.enum(TAG_COLORS).optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

function toSlug(name: string): string {
  return normalizeVietnamese(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export async function GET() {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const [tags, products] = await Promise.all([
    prisma.productTag.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.product.findMany({
      select: { tags: true },
    }),
  ]);

  const countMap = new Map<string, number>();
  for (const p of products) {
    for (const raw of (p.tags || "").split(",")) {
      const slug = raw.trim().toLowerCase();
      if (slug) countMap.set(slug, (countMap.get(slug) || 0) + 1);
    }
  }

  return NextResponse.json({
    tags: tags.map((t) => ({
      ...t,
      productCount: countMap.get(t.slug.toLowerCase()) || 0,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = createTagSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Thông tin thẻ tag không hợp lệ" },
      { status: 400 }
    );
  }

  const baseSlug =
    toSlug(parsed.data.slug || parsed.data.name) || `tag-${Date.now()}`;
  const exists = await prisma.productTag.findUnique({ where: { slug: baseSlug } });
  const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-3)}` : baseSlug;

  const created = await prisma.productTag.create({
    data: {
      name: parsed.data.name,
      slug,
      color: parsed.data.color,
      sortOrder: parsed.data.sortOrder,
    },
  });

  invalidateCatalogCache();
  revalidatePath("/", "layout");
  prewarmAllLocales([created.name]).catch(() => {});
  return NextResponse.json(
    { tag: { ...created, productCount: 0 } },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = updateTagSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu cập nhật tag không hợp lệ" },
      { status: 400 }
    );
  }

  const updated = await prisma.productTag.update({
    where: { id: parsed.data.id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
      ...(parsed.data.sortOrder !== undefined
        ? { sortOrder: parsed.data.sortOrder }
        : {}),
      ...(parsed.data.isActive !== undefined
        ? { isActive: parsed.data.isActive }
        : {}),
    },
  });

  invalidateCatalogCache();
  revalidatePath("/", "layout");
  if (parsed.data.name !== undefined) {
    prewarmAllLocales([updated.name]).catch(() => {});
  }
  return NextResponse.json({ tag: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Thiếu ID thẻ tag" }, { status: 400 });
  }

  const tag = await prisma.productTag.findUnique({ where: { id } });
  if (!tag) {
    return NextResponse.json({ error: "Không tìm thấy thẻ tag" }, { status: 404 });
  }

  // Remove deleted tag slug from products that reference it
  const affected = await prisma.product.findMany({
    where: { tags: { contains: tag.slug } },
    select: { id: true, tags: true },
  });
  for (const p of affected) {
    const nextTags = p.tags
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== tag.slug.toLowerCase())
      .join(",");
    if (nextTags !== p.tags) {
      await prisma.product.update({
        where: { id: p.id },
        data: { tags: nextTags },
      });
    }
  }

  await prisma.productTag.delete({ where: { id } });
  invalidateCatalogCache();
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
