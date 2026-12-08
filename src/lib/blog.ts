import { prisma } from "@/lib/prisma";
import { isSafeMediaUrl } from "@/lib/security";
import {
  getGuideBySlug as getStaticGuideBySlug,
  PETSHOP_GUIDES,
  type GuideIllustration,
  type PetShopGuide,
} from "@/lib/petshop-guides";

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

  return {
    slug: post.slug,
    title: post.title,
    description: post.description || post.title,
    coverImage: cleanCover || fallbackInlineImg,
    tag: post.tag || "Kinh nghiệm Pet Shop",
    readMinutes: Math.max(1, post.readMinutes || 4),
    publishedAt: post.createdAt.toISOString().slice(0, 10),
    relatedCategorySlug: post.relatedCategorySlug || undefined,
    sections,
    faqs: [],
  };
}

export async function getAllPublishedGuides(): Promise<PetShopGuide[]> {
  try {
    const dbPosts = await prisma.blogPost.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: "desc" },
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
    const dbPost = await prisma.blogPost.findUnique({
      where: { slug },
    });
    if (dbPost && dbPost.isPublished) {
      return mapDbPostToGuide(dbPost);
    }
  } catch (err) {
    console.error("getPublishedGuideBySlug DB fallback:", err);
  }
  return getStaticGuideBySlug(slug) ?? null;
}
