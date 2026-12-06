import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { getSiteUrl } from "@/lib/seo";
import { getAllPublishedGuides } from "@/lib/blog";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const guides = await getAllPublishedGuides();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${siteUrl}/chinh-sach-si`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${siteUrl}/kien-thuc`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...guides.map((g) => ({
      url: `${siteUrl}/kien-thuc/${g.slug}`,
      lastModified: new Date(g.publishedAt),
      changeFrequency: "monthly" as const,
      priority: 0.75,
    })),
  ];

  try {
    const [categories, products] = await Promise.all([
      prisma.category.findMany({
        select: { slug: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.product.findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    const categoryEntries: MetadataRoute.Sitemap = categories.map((c) => ({
      url: `${siteUrl}/danh-muc/${c.slug}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.85,
    }));

    const productEntries: MetadataRoute.Sitemap = products.map((p) => ({
      url: `${siteUrl}/san-pham/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly",
      priority: 0.75,
    }));

    return [...staticEntries, ...categoryEntries, ...productEntries];
  } catch (err) {
    console.error("sitemap.ts DB error:", err);
    return staticEntries;
  }
}
