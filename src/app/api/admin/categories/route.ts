import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { normalizeVietnamese } from "@/lib/text";
import { invalidateCatalogCache } from "@/lib/catalog";
import { prewarmAllLocales } from "@/lib/i18n/translator";
import { getCategorySeoCopy } from "@/lib/seo";

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  sortOrder: z.number().int().min(0).max(999).optional().default(10),
});

const updateCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(100).optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

function toSlug(name: string): string {
  return normalizeVietnamese(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function GET() {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;
  const categories = await prisma.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { sortOrder: "asc" },
  });
  return NextResponse.json({ categories });
}

export async function POST(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Tên danh mục chưa hợp lệ" }, { status: 400 });
  }

  const baseSlug = toSlug(parsed.data.name) || `cat-${Date.now()}`;
  const exists = await prisma.category.findUnique({ where: { slug: baseSlug } });
  const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

  const created = await prisma.category.create({
    data: {
      name: parsed.data.name,
      slug,
      sortOrder: parsed.data.sortOrder,
    },
    include: { _count: { select: { products: true } } },
  });

  invalidateCatalogCache();
  revalidatePath("/", "layout");
  const copy = getCategorySeoCopy(created.name, created.slug, 0);
  prewarmAllLocales([
    created.name,
    copy.headline,
    copy.intro,
    ...copy.faqs.flatMap((f) => [f.q, f.a]),
  ]).catch(() => {});
  return NextResponse.json({ category: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = updateCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu danh mục không hợp lệ" }, { status: 400 });
  }

  const updated = await prisma.category.update({
    where: { id: parsed.data.id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.sortOrder !== undefined
        ? { sortOrder: parsed.data.sortOrder }
        : {}),
    },
    include: { _count: { select: { products: true } } },
  });

  invalidateCatalogCache();
  revalidatePath("/", "layout");
  if (parsed.data.name !== undefined) {
    const copy = getCategorySeoCopy(
      updated.name,
      updated.slug,
      updated._count.products
    );
    prewarmAllLocales([
      updated.name,
      copy.headline,
      copy.intro,
      ...copy.faqs.flatMap((f) => [f.q, f.a]),
    ]).catch(() => {});
  }
  return NextResponse.json({ category: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Thiếu ID danh mục" }, { status: 400 });
  }

  const cat = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true } } },
  });
  if (!cat) {
    return NextResponse.json({ error: "Không tìm thấy danh mục" }, { status: 404 });
  }
  if (cat._count.products > 0) {
    return NextResponse.json(
      {
        error: `Danh mục "${cat.name}" đang có ${cat._count.products} sản phẩm. Hãy chuyển sản phẩm sang danh mục khác trước khi xóa.`,
      },
      { status: 400 }
    );
  }

  await prisma.category.delete({ where: { id } });
  invalidateCatalogCache();
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
