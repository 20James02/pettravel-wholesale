import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isSafeMediaUrl } from "@/lib/security";

const patchProductSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  categoryId: z.string().min(1).optional(),
  tags: z.string().max(120).optional(),
  description: z.string().max(2000).optional(),
  imageUrl: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission("products:manage");
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = patchProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu sản phẩm không hợp lệ" },
      { status: 400 }
    );
  }

  if (parsed.data.imageUrl !== undefined && !isSafeMediaUrl(parsed.data.imageUrl)) {
    return NextResponse.json(
      { error: "Đường dẫn ảnh sản phẩm không hợp lệ" },
      { status: 400 }
    );
  }

  const updated = await prisma.product.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.categoryId !== undefined
        ? { categoryId: parsed.data.categoryId }
        : {}),
      ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
      ...(parsed.data.description !== undefined
        ? { description: parsed.data.description }
        : {}),
      ...(parsed.data.imageUrl !== undefined
        ? { imageUrl: parsed.data.imageUrl }
        : {}),
      ...(parsed.data.isActive !== undefined
        ? { isActive: parsed.data.isActive }
        : {}),
    },
    select: {
      id: true,
      name: true,
      tags: true,
      imageUrl: true,
      isActive: true,
      categoryId: true,
    },
  });

  return NextResponse.json({ product: updated });
}
