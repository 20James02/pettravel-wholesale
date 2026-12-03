import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { normalizeVietnamese } from "@/lib/text";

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
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "products:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const categories = await prisma.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { sortOrder: "asc" },
  });
  return NextResponse.json({ categories });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "products:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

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

  return NextResponse.json({ category: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user.role, "products:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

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

  return NextResponse.json({ category: updated });
}
