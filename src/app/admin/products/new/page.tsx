import { prisma } from "@/lib/prisma";
import { ProductEditorForm } from "@/components/admin/ProductEditorForm";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  const categories = await prisma.category.findMany({
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true },
  });

  return (
    <ProductEditorForm
      mode="create"
      categories={categories}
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
