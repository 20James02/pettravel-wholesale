import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { ProductEditorForm } from "@/components/admin/ProductEditorForm";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  await requireAdminPagePermission("products:manage");
  const [categories, dbTags] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true },
    }),
    prisma.productTag.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <ProductEditorForm
      mode="create"
      categories={categories}
      availableTags={dbTags.map((t) => ({ key: t.slug, label: t.name }))}
      initial={{
        code: "",
        name: "",
        categoryId: categories[0]?.id || "",
        description: "",
        dimensions: "",
        stockNote: "",
        tags: "",
        isActive: true,
        imageUrl: "",
        images: [],
        variants: [],
      }}
    />
  );
}
