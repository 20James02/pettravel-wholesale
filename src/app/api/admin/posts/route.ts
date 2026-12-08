import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { isSafeMediaUrl } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";
import { parseMarkdownToSections, slugifyVietnamese } from "@/lib/blog";
import { prewarmAllLocales } from "@/lib/i18n/translator";

export async function GET() {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;

  const posts = await prisma.blogPost.findMany({
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ posts });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;
  const user = auth.user;

  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (title.length < 5 || title.length > 200) {
      return NextResponse.json(
        { error: "Tiêu đề bài viết phải từ 5 đến 200 ký tự." },
        { status: 400 }
      );
    }

    const rawSlug = String(body.slug || "").trim();
    const slug = slugifyVietnamese(rawSlug || title);
    if (!slug || slug.length < 3) {
      return NextResponse.json(
        { error: "Đường dẫn (slug) không hợp lệ." },
        { status: 400 }
      );
    }

    const description = String(body.description || "").trim().slice(0, 400);
    const coverImage = String(body.coverImage || "").trim().slice(0, 500);
    if (coverImage && !isSafeMediaUrl(coverImage)) {
      return NextResponse.json(
        { error: "Đường dẫn ảnh bìa không hợp lệ." },
        { status: 400 }
      );
    }
    const tag = String(body.tag || "Kinh nghiệm Pet Shop").trim().slice(0, 60);
    const readMinutes = Math.min(
      60,
      Math.max(1, parseInt(String(body.readMinutes || "4"), 10) || 4)
    );
    const relatedCategorySlug = String(body.relatedCategorySlug || "")
      .trim()
      .slice(0, 80);
    const contentMarkdown = String(body.contentMarkdown || "").trim();
    if (contentMarkdown.length < 20) {
      return NextResponse.json(
        { error: "Nội dung bài viết tối thiểu 20 ký tự." },
        { status: 400 }
      );
    }
    const isPublished = body.isPublished !== false;

    const existing = await prisma.blogPost.findUnique({ where: { slug } });
    if (existing) {
      return NextResponse.json(
        { error: `Đường dẫn "${slug}" đã tồn tại. Vui lòng chọn slug khác.` },
        { status: 409 }
      );
    }

    const post = await prisma.blogPost.create({
      data: {
        slug,
        title,
        description,
        coverImage,
        tag,
        readMinutes,
        relatedCategorySlug,
        contentMarkdown,
        isPublished,
        authorName: user.shopName || "LyePet WholeSale",
      },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: "ADMIN_CREATED_BLOG_POST",
      metadata: { postId: post.id, slug: post.slug, title: post.title },
    });

    revalidatePath("/kien-thuc");
    revalidatePath(`/kien-thuc/${post.slug}`);
    revalidatePath("/sitemap.xml");
    const postSections = parseMarkdownToSections(post.contentMarkdown);
    await prewarmAllLocales([
      post.title,
      post.description,
      post.tag,
      ...postSections.flatMap((s) => [
        s.heading,
        ...s.paragraphs,
        ...(s.bullets || []),
        ...(s.images || []).map((img) => img.caption),
      ]),
    ]);

    return NextResponse.json({ post }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/posts error:", err);
    return NextResponse.json(
      { error: "Không thể tạo bài viết lúc này." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;
  const user = auth.user;

  try {
    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Thiếu ID bài viết." }, { status: 400 });
    }

    const existing = await prisma.blogPost.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết." },
        { status: 404 }
      );
    }

    const data: Record<string, unknown> = {};
    if (typeof body.title === "string") {
      const t = body.title.trim();
      if (t.length < 5 || t.length > 200) {
        return NextResponse.json(
          { error: "Tiêu đề bài viết phải từ 5 đến 200 ký tự." },
          { status: 400 }
        );
      }
      data.title = t;
    }

    if (typeof body.slug === "string") {
      const nextSlug = slugifyVietnamese(body.slug.trim());
      if (!nextSlug || nextSlug.length < 3) {
        return NextResponse.json(
          { error: "Đường dẫn (slug) không hợp lệ." },
          { status: 400 }
        );
      }
      if (nextSlug !== existing.slug) {
        const dup = await prisma.blogPost.findUnique({
          where: { slug: nextSlug },
        });
        if (dup) {
          return NextResponse.json(
            { error: `Đường dẫn "${nextSlug}" đã tồn tại.` },
            { status: 409 }
          );
        }
      }
      data.slug = nextSlug;
    }

    if (typeof body.description === "string") {
      data.description = body.description.trim().slice(0, 400);
    }
    if (typeof body.coverImage === "string") {
      const nextCover = body.coverImage.trim().slice(0, 500);
      if (nextCover && !isSafeMediaUrl(nextCover)) {
        return NextResponse.json(
          { error: "Đường dẫn ảnh bìa không hợp lệ." },
          { status: 400 }
        );
      }
      data.coverImage = nextCover;
    }
    if (typeof body.tag === "string") {
      data.tag = body.tag.trim().slice(0, 60) || "Kinh nghiệm Pet Shop";
    }
    if (body.readMinutes !== undefined) {
      data.readMinutes = Math.min(
        60,
        Math.max(1, parseInt(String(body.readMinutes), 10) || 4)
      );
    }
    if (typeof body.relatedCategorySlug === "string") {
      data.relatedCategorySlug = body.relatedCategorySlug.trim().slice(0, 80);
    }
    if (typeof body.contentMarkdown === "string") {
      const md = body.contentMarkdown.trim();
      if (md.length < 20) {
        return NextResponse.json(
          { error: "Nội dung bài viết tối thiểu 20 ký tự." },
          { status: 400 }
        );
      }
      data.contentMarkdown = md;
    }
    if (typeof body.isPublished === "boolean") {
      data.isPublished = body.isPublished;
    }

    const updated = await prisma.blogPost.update({
      where: { id },
      data,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: "ADMIN_UPDATED_BLOG_POST",
      metadata: {
        postId: updated.id,
        slug: updated.slug,
        title: updated.title,
        isPublished: updated.isPublished,
      },
    });

    revalidatePath("/kien-thuc");
    revalidatePath(`/kien-thuc/${existing.slug}`);
    revalidatePath(`/kien-thuc/${updated.slug}`);
    revalidatePath("/sitemap.xml");
    const updatedSections = parseMarkdownToSections(updated.contentMarkdown);
    await prewarmAllLocales([
      updated.title,
      updated.description,
      updated.tag,
      ...updatedSections.flatMap((s) => [
        s.heading,
        ...s.paragraphs,
        ...(s.bullets || []),
        ...(s.images || []).map((img) => img.caption),
      ]),
    ]);

    return NextResponse.json({ post: updated });
  } catch (err) {
    console.error("PATCH /api/admin/posts error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật bài viết lúc này." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminPermission("marketing:manage");
  if (auth.response) return auth.response;
  const user = auth.user;

  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "Thiếu ID bài viết." }, { status: 400 });
    }

    const existing = await prisma.blogPost.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết." },
        { status: 404 }
      );
    }

    await prisma.blogPost.delete({ where: { id } });

    await recordAuditLog({
      actorUserId: user.id,
      action: "ADMIN_DELETED_BLOG_POST",
      metadata: { postId: id, slug: existing.slug, title: existing.title },
    });

    revalidatePath("/kien-thuc");
    revalidatePath(`/kien-thuc/${existing.slug}`);
    revalidatePath("/sitemap.xml");

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/posts error:", err);
    return NextResponse.json(
      { error: "Không thể xóa bài viết lúc này." },
      { status: 500 }
    );
  }
}
