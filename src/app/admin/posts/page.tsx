import { prisma } from "@/lib/prisma";
import { requireAdminPagePermission } from "@/lib/auth";
import { promoteDueScheduledPosts } from "@/lib/blog";
import { PETSHOP_GUIDES } from "@/lib/petshop-guides";
import { AdminPostsClient } from "@/components/admin/AdminPostsClient";

export const dynamic = "force-dynamic";

export default async function AdminPostsPage() {
  await requireAdminPagePermission("marketing:manage");
  await promoteDueScheduledPosts(new Date());

  const [posts, categories] = await Promise.all([
    prisma.blogPost.findMany({
      orderBy: { updatedAt: "desc" },
    }),
    prisma.category.findMany({
      select: { slug: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <AdminPostsClient
      initialPosts={posts.map((p) => ({
        ...p,
        scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      }))}
      categories={categories}
      builtInCount={PETSHOP_GUIDES.length}
    />
  );
}
