import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { isSafeMediaUrl } from "@/lib/security";
import {
  getGuideBySlug as getStaticGuideBySlug,
  PETSHOP_GUIDES,
  type GuideIllustration,
  type PetShopGuide,
} from "@/lib/petshop-guides";

export type BlogLifecycleStatus = "PUBLISHED" | "SCHEDULED" | "DRAFT";

export function getBlogPostStatus(
  post: { isPublished: boolean; scheduledAt?: Date | string | null },
  now: Date = new Date()
): BlogLifecycleStatus {
  if (!post.isPublished) return "DRAFT";
  if (post.scheduledAt) {
    const ts =
      post.scheduledAt instanceof Date
        ? post.scheduledAt.getTime()
        : new Date(post.scheduledAt).getTime();
    if (!Number.isNaN(ts) && ts > now.getTime()) {
      return "SCHEDULED";
    }
  }
  return "PUBLISHED";
}

function formatVnDateISO(dt: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

/**
 * Atomically promotes any scheduled posts whose `scheduledAt <= now`
 * to live published status (`scheduledAt = null`, `publishedAt = scheduledAt`)
 * and records an AuditLog entry once per post.
 */
export async function promoteDueScheduledPosts(
  now: Date = new Date()
): Promise<{ promotedCount: number; promotedSlugs: string[] }> {
  try {
    const duePosts = await prisma.blogPost.findMany({
      where: {
        isPublished: true,
        scheduledAt: {
          not: null,
          lte: now,
        },
      },
      select: {
        id: true,
        slug: true,
        title: true,
        scheduledAt: true,
      },
    });

    if (duePosts.length === 0) {
      return { promotedCount: 0, promotedSlugs: [] };
    }

    const promotedSlugs: string[] = [];
    for (const post of duePosts) {
      const effectivePub = post.scheduledAt ?? now;
      const updated = await prisma.blogPost.updateMany({
        where: {
          id: post.id,
          isPublished: true,
          scheduledAt: {
            not: null,
            lte: now,
          },
        },
        data: {
          scheduledAt: null,
          publishedAt: effectivePub,
        },
      });
      if (updated.count > 0) {
        promotedSlugs.push(post.slug);
        await recordAuditLog({
          action: "BLOG_POST_AUTO_PUBLISHED",
          metadata: {
            postId: post.id,
            slug: post.slug,
            title: post.title,
            scheduledAt: effectivePub.toISOString(),
          },
        });
      }
    }

    return {
      promotedCount: promotedSlugs.length,
      promotedSlugs,
    };
  } catch (err) {
    console.error("promoteDueScheduledPosts error:", err);
    return { promotedCount: 0, promotedSlugs: [] };
  }
}

export function slugifyVietnamese(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

/**
 * Safely parses simple Markdown (`## Heading`, `- bullet`, `![caption](url)`, paragraphs)
 * into structured React-safe sections (never renders raw HTML).
 */
export function parseMarkdownToSections(
  markdown: string
): PetShopGuide["sections"] {
  const lines = (markdown || "").replace(/\r\n/g, "\n").split("\n");
  const sections: PetShopGuide["sections"] = [];

  let currentHeading = "Nội dung chi tiết";
  let currentParagraphs: string[] = [];
  let currentBullets: string[] = [];
  let currentImages: GuideIllustration[] = [];
  let paragraphBuf: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuf.length > 0) {
      currentParagraphs.push(paragraphBuf.join(" ").trim());
      paragraphBuf = [];
    }
  };

  const flushSection = () => {
    flushParagraph();
    if (
      currentParagraphs.length > 0 ||
      currentBullets.length > 0 ||
      currentImages.length > 0
    ) {
      sections.push({
        heading: currentHeading,
        paragraphs: currentParagraphs,
        ...(currentBullets.length > 0 ? { bullets: currentBullets } : {}),
        ...(currentImages.length > 0 ? { images: currentImages } : {}),
      });
    }
    currentParagraphs = [];
    currentBullets = [];
    currentImages = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushSection();
      currentHeading = headingMatch[1].trim();
      continue;
    }

    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch) {
      const caption = imgMatch[1].trim();
      const url = imgMatch[2].trim();
      if (url && isSafeMediaUrl(url)) {
        flushParagraph();
        currentImages.push({
          url,
          caption: caption || currentHeading,
        });
      }
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      currentBullets.push(bulletMatch[1].trim());
      continue;
    }

    paragraphBuf.push(line);
  }

  flushSection();

  if (sections.length === 0) {
    sections.push({
      heading: "Thông tin bài viết",
      paragraphs: ["Nội dung đang được cập nhật."],
    });
  }

  return sections;
}

function mapDbPostToGuide(post: {
  slug: string;
  title: string;
  description: string;
  coverImage?: string;
  tag: string;
  readMinutes: number;
  relatedCategorySlug: string;
  contentMarkdown: string;
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PetShopGuide {
  const sections = parseMarkdownToSections(post.contentMarkdown);
  const cleanCover =
    post.coverImage && isSafeMediaUrl(post.coverImage)
      ? post.coverImage.trim()
      : "";
  const fallbackInlineImg =
    sections.find((s) => s.images && s.images.length > 0)?.images?.[0]?.url ||
    undefined;
  const effectiveDate = post.publishedAt ?? post.scheduledAt ?? post.createdAt;

  return {
    slug: post.slug,
    title: post.title,
    description: post.description || post.title,
    coverImage: cleanCover || fallbackInlineImg,
    tag: post.tag || "Kinh nghiệm Pet Shop",
    readMinutes: Math.max(1, post.readMinutes || 4),
    publishedAt: formatVnDateISO(effectiveDate),
    relatedCategorySlug: post.relatedCategorySlug || undefined,
    sections,
    faqs: [],
  };
}

export async function getAllPublishedGuides(): Promise<PetShopGuide[]> {
  try {
    const now = new Date();
    await promoteDueScheduledPosts(now);

    const dbPosts = await prisma.blogPost.findMany({
      where: {
        isPublished: true,
        OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
      },
    });

    dbPosts.sort((a, b) => {
      const ta = (a.publishedAt ?? a.scheduledAt ?? a.createdAt).getTime();
      const tb = (b.publishedAt ?? b.scheduledAt ?? b.createdAt).getTime();
      return tb - ta;
    });

    const dbGuides = dbPosts.map(mapDbPostToGuide);
    const dbSlugSet = new Set(dbGuides.map((g) => g.slug));
    const staticFallback = PETSHOP_GUIDES.filter((g) => !dbSlugSet.has(g.slug));

    return [...dbGuides, ...staticFallback];
  } catch (err) {
    console.error("getAllPublishedGuides DB fallback:", err);
    return PETSHOP_GUIDES;
  }
}

export async function getPublishedGuideBySlug(
  slug: string
): Promise<PetShopGuide | null> {
  try {
    const now = new Date();
    await promoteDueScheduledPosts(now);

    const dbPost = await prisma.blogPost.findUnique({
      where: { slug },
    });
    if (dbPost) {
      // Never fall back to static if a DB post with this slug exists in DRAFT or SCHEDULED state
      if (
        dbPost.isPublished &&
        (!dbPost.scheduledAt || dbPost.scheduledAt <= now)
      ) {
        return mapDbPostToGuide(dbPost);
      }
      return null;
    }
  } catch (err) {
    console.error("getPublishedGuideBySlug DB fallback:", err);
  }
  return getStaticGuideBySlug(slug) ?? null;
}

export async function getPreviewGuideBySlug(slug: string): Promise<{
  guide: PetShopGuide;
  status: BlogLifecycleStatus;
  scheduledAt: string | null;
} | null> {
  try {
    const now = new Date();
    await promoteDueScheduledPosts(now);

    const dbPost = await prisma.blogPost.findUnique({
      where: { slug },
    });
    if (dbPost) {
      return {
        guide: mapDbPostToGuide(dbPost),
        status: getBlogPostStatus(dbPost, now),
        scheduledAt: dbPost.scheduledAt
          ? dbPost.scheduledAt.toISOString()
          : null,
      };
    }
  } catch (err) {
    console.error("getPreviewGuideBySlug error:", err);
  }
  const staticGuide = getStaticGuideBySlug(slug);
  if (staticGuide) {
    return { guide: staticGuide, status: "PUBLISHED", scheduledAt: null };
  }
  return null;
}
