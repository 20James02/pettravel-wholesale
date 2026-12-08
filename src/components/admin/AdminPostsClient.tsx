"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatDateVN } from "@/lib/text";
import {
  BookOpen,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Search,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  ImagePlus,
  UploadCloud,
} from "lucide-react";

export interface AdminBlogPostDTO {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImage?: string;
  tag: string;
  readMinutes: number;
  relatedCategorySlug: string;
  contentMarkdown: string;
  isPublished: boolean;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

interface AdminPostsClientProps {
  initialPosts: AdminBlogPostDTO[];
  categories: Array<{ slug: string; name: string }>;
  builtInCount: number;
}

function toSlugPreview(input: string): string {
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

const EMPTY_FORM = {
  id: "",
  title: "",
  slug: "",
  coverImage: "",
  tag: "Kinh nghiệm Pet Shop",
  readMinutes: 4,
  relatedCategorySlug: "",
  description: "",
  contentMarkdown: `## 1. Vì sao chủ Pet Shop cần chú ý điểm này?\nViết đoạn mở đầu ngắn gọn, đi thẳng vào vấn đề vận hành hoặc nhập hàng của Pet Shop.\n\n## 2. Gợi ý cơ cấu nhập sỉ thực chiến\n- Ưu tiên các mã quay vòng nhanh (size S–M–L hoặc phụ kiện thiết yếu).\n- Giữ tồn kho hợp lý, chia ngân sách theo từng nhóm sản phẩm.\n- Kiểm tra tồn kho live trước khi chốt đơn trên hệ thống sỉ.`,
  isPublished: true,
};

function parsePreviewMarkdown(md: string) {
  const lines = (md || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: Array<
    | { type: "h2"; text: string }
    | { type: "p"; text: string }
    | { type: "li"; text: string }
    | { type: "img"; url: string; caption: string }
  > = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#{1,3}\s+(.+)$/);
    if (h) {
      blocks.push({ type: "h2", text: h[1].trim() });
      continue;
    }
    const im = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (im) {
      blocks.push({ type: "img", caption: im[1].trim(), url: im[2].trim() });
      continue;
    }
    const b = line.match(/^[-*•]\s+(.+)$/);
    if (b) {
      blocks.push({ type: "li", text: b[1].trim() });
      continue;
    }
    blocks.push({ type: "p", text: line });
  }
  return blocks;
}

export function AdminPostsClient({
  initialPosts,
  categories,
  builtInCount,
}: AdminPostsClientProps) {
  const [posts, setPosts] = useState<AdminBlogPostDTO[]>(initialPosts);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const inlineFileRef = useRef<HTMLInputElement | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tag.toLowerCase().includes(q)
    );
  }, [posts, search]);

  const publishedCount = posts.filter((p) => p.isPublished).length;
  const draftCount = posts.length - publishedCount;

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setSlugTouched(false);
    setPreviewMode(false);
    setBanner(null);
    setModalOpen(true);
  };

  const openEditModal = (post: AdminBlogPostDTO) => {
    setForm({
      id: post.id,
      title: post.title,
      slug: post.slug,
      coverImage: post.coverImage || "",
      tag: post.tag,
      readMinutes: post.readMinutes,
      relatedCategorySlug: post.relatedCategorySlug || "",
      description: post.description,
      contentMarkdown: post.contentMarkdown,
      isPublished: post.isPublished,
    });
    setSlugTouched(true);
    setPreviewMode(false);
    setBanner(null);
    setModalOpen(true);
  };

  const uploadBlogImage = async (file: File): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("folder", "blog");
    const res = await fetch("/api/admin/upload", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
      setBanner({
        type: "error",
        text: data.error || "Không thể tải ảnh lên Cloudflare R2.",
      });
      return null;
    }
    return String(data.url);
  };

  const handleCoverFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingCover(true);
    try {
      const url = await uploadBlogImage(file);
      if (url) {
        setForm((prev) => ({ ...prev, coverImage: url }));
      }
    } finally {
      setUploadingCover(false);
    }
  };

  const handleInlineFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingInline(true);
    try {
      const url = await uploadBlogImage(file);
      if (!url) return;
      const caption =
        window.prompt(
          "Nhập chú thích minh họa cho ảnh (sẽ tự dịch sang 7 ngôn ngữ ASEAN):",
          form.title || "Ảnh minh họa thực tế tại kho sỉ LyePet WholeSale"
        ) || "Ảnh minh họa thực tế tại kho sỉ LyePet WholeSale";
      const snippet = `\n![${caption.trim()}](${url})\n`;
      const el = contentTextareaRef.current;
      if (el) {
        const start = el.selectionStart ?? form.contentMarkdown.length;
        const end = el.selectionEnd ?? form.contentMarkdown.length;
        const nextMd =
          form.contentMarkdown.slice(0, start) +
          snippet +
          form.contentMarkdown.slice(end);
        setForm((prev) => ({ ...prev, contentMarkdown: nextMd }));
      } else {
        setForm((prev) => ({
          ...prev,
          contentMarkdown: `${prev.contentMarkdown}\n${snippet}`,
        }));
      }
    } finally {
      setUploadingInline(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/admin/posts", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          title: form.title,
          slug: form.slug || toSlugPreview(form.title),
          coverImage: form.coverImage.trim(),
          tag: form.tag,
          readMinutes: Number(form.readMinutes) || 4,
          relatedCategorySlug: form.relatedCategorySlug,
          description: form.description,
          contentMarkdown: form.contentMarkdown,
          isPublished: form.isPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Lưu bài viết thất bại.",
        });
        return;
      }

      const saved: AdminBlogPostDTO = {
        ...data.post,
        createdAt: String(data.post.createdAt),
        updatedAt: String(data.post.updatedAt),
      };

      setPosts((prev) =>
        isEdit
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev]
      );
      setModalOpen(false);
      setBanner({
        type: "success",
        text: isEdit
          ? `Đã cập nhật bài viết "${saved.title}" và làm mới sitemap SEO.`
          : `Đã xuất bản bài viết "${saved.title}" lên trang /kien-thuc & sitemap.xml.`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Lỗi kết nối máy chủ khi lưu bài viết.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (post: AdminBlogPostDTO) => {
    setTogglingId(post.id);
    try {
      const res = await fetch("/api/admin/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: post.id, isPublished: !post.isPublished }),
      });
      const data = await res.json();
      if (res.ok && data.post) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, isPublished: Boolean(data.post.isPublished) }
              : p
          )
        );
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (post: AdminBlogPostDTO) => {
    if (
      !window.confirm(
        `Xóa vĩnh viễn bài viết "${post.title}"? Đường dẫn /kien-thuc/${post.slug} sẽ không còn khả dụng.`
      )
    ) {
      return;
    }
    setDeletingId(post.id);
    try {
      const res = await fetch(
        `/api/admin/posts?id=${encodeURIComponent(post.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        setBanner({
          type: "success",
          text: `Đã xóa bài viết "${post.title}".`,
        });
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <BookOpen className="h-5 w-5 text-teal-700" />
            Quản lý Bài viết SEO (/kien-thuc)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Đăng bài hướng dẫn nhập sỉ, bảng size, xu hướng phụ kiện để kéo traffic Google tự nhiên về trang sỉ &amp; tự động cập nhật{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">/sitemap.xml</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/kien-thuc"
            target="_blank"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:border-teal-500 hover:text-teal-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Xem trang Cẩm nang
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Viết bài SEO mới
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">
            Bài viết Admin tạo
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {posts.length}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-emerald-700">
            Đang xuất bản
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-800">
            {publishedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-amber-700">
            Bản nháp (Ẩn)
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-800">
            {draftCount}
          </div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-teal-700">
            Bài cẩm nang sẵn có
          </div>
          <div className="mt-1 text-2xl font-bold text-teal-800">
            {builtInCount}
          </div>
        </div>
      </div>

      {/* Search + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tiêu đề, slug hoặc chuyên mục..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-800 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500">
            Hiển thị <b>{filteredPosts.length}</b> bài viết tự tạo
          </span>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-12 text-center">
            <FileText className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {posts.length === 0
                ? "Chưa có bài viết tự tạo nào trong cơ sở dữ liệu"
                : "Không tìm thấy bài viết khớp từ khóa"}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Hệ thống đang hiển thị sẵn {builtInCount} bài cẩm nang chuẩn SEO tại{" "}
              <Link href="/kien-thuc" className="font-bold text-teal-700 underline">
                /kien-thuc
              </Link>
              . Bấm nút <b>Viết bài SEO mới</b> để xuất bản thêm bài viết thu hút chủ Pet Shop!
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2.5">Tiêu đề &amp; Đường dẫn</th>
                  <th className="px-3 py-2.5">Chuyên mục</th>
                  <th className="px-3 py-2.5">Trạng thái</th>
                  <th className="px-3 py-2.5">Cập nhật</th>
                  <th className="px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPosts.map((post) => (
                  <tr key={post.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        {post.coverImage ? (
                          <img
                            src={post.coverImage}
                            alt={post.title}
                            className="h-9 w-16 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-[10px] text-slate-400">
                            16:9
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900">
                            {post.title}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                            /kien-thuc/{post.slug}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                        {post.tag}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        disabled={togglingId === post.id}
                        onClick={() => handleTogglePublish(post)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          post.isPublished
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {post.isPublished ? (
                          <>
                            <Eye className="h-3 w-3" /> Đang xuất bản
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" /> Bản nháp
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-slate-500">
                      {formatDateVN(post.updatedAt)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {post.isPublished && (
                          <Link
                            href={`/kien-thuc/${post.slug}`}
                            target="_blank"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                            title="Xem bài viết live"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(post)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                          title="Chỉnh sửa"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === post.id}
                          onClick={() => handleDelete(post)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          title="Xóa bài viết"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Popup Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <BookOpen className="h-4 w-4 text-teal-700" />
                {form.id ? "Chỉnh sửa bài viết SEO" : "Viết bài SEO mới"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
            >
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Tiêu đề bài viết (H1 &amp; Title Google) *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      title: nextTitle,
                      slug: slugTouched ? prev.slug : toSlugPreview(nextTitle),
                    }));
                  }}
                  placeholder="VD: Kinh nghiệm nhập sỉ quần áo chó mèo mùa hè bán chạy cho Pet Shop"
                  className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Đường dẫn URL (Slug SEO) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setForm((prev) => ({ ...prev, slug: e.target.value }));
                    }}
                    placeholder="kinh-nghiem-nhap-si-quan-ao-cho-meo"
                    className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Nhãn chuyên mục (Tag hiển thị)
                  </label>
                  <input
                    type="text"
                    value={form.tag}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, tag: e.target.value }))
                    }
                    placeholder="VD: Kinh nghiệm Pet Shop / Bảng size / Nguồn sỉ"
                    className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Danh mục sản phẩm gợi ý cuối bài
                  </label>
                  <select
                    value={form.relatedCategorySlug}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        relatedCategorySlug: e.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="">Tất cả sản phẩm nổi bật</option>
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Thời gian đọc ước tính (phút)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={form.readMinutes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        readMinutes: parseInt(e.target.value || "4", 10),
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-bold text-slate-700">
                    Ảnh bìa bài viết (Tỉ lệ 16:9 — Hiển thị trên danh sách &amp; OpenGraph SEO)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={coverFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverFileRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                    >
                      {uploadingCover ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="h-3.5 w-3.5" />
                      )}
                      Tải ảnh bìa lên R2
                    </button>
                    {form.coverImage && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, coverImage: "" }))
                        }
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={form.coverImage}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, coverImage: e.target.value }))
                  }
                  placeholder="https://... hoặc bấm nút Tải ảnh bìa lên R2"
                  className="h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                {form.coverImage && (
                  <div className="mt-2 aspect-[16/9] max-h-44 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    <img
                      src={form.coverImage}
                      alt="Xem trước ảnh bìa"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Mô tả ngắn SEO (Meta Description — tối đa 160–300 ký tự)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Tóm tắt ngắn nội dung bài viết hiển thị trên Google Search và thẻ bài viết..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-bold text-slate-700">
                    Nội dung bài viết (<code>## Mục</code>, <code>- Ý chính</code>, <code>![Chú thích](url)</code>) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={inlineFileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleInlineFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingInline}
                      onClick={() => inlineFileRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                    >
                      {uploadingInline ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5" />
                      )}
                      Chèn ảnh minh họa
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        previewMode
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {previewMode ? "Quay lại soạn thảo" : "Xem trước bài viết"}
                    </button>
                  </div>
                </div>

                {previewMode ? (
                  <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    {parsePreviewMarkdown(form.contentMarkdown).map((b, idx) => {
                      if (b.type === "h2") {
                        return (
                          <h3
                            key={idx}
                            className="pt-1 text-sm font-bold text-slate-900"
                          >
                            {b.text}
                          </h3>
                        );
                      }
                      if (b.type === "li") {
                        return (
                          <div
                            key={idx}
                            className="flex items-start gap-2 pl-1 text-xs text-slate-700"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                            <span>{b.text}</span>
                          </div>
                        );
                      }
                      if (b.type === "img") {
                        return (
                          <figure
                            key={idx}
                            className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                          >
                            <img
                              src={b.url}
                              alt={b.caption}
                              className="max-h-56 w-full object-contain bg-slate-50"
                            />
                            {b.caption && (
                              <figcaption className="border-t border-slate-100 px-3 py-1.5 text-center text-[11px] italic text-slate-500">
                                {b.caption}
                              </figcaption>
                            )}
                          </figure>
                        );
                      }
                      return (
                        <p
                          key={idx}
                          className="text-xs leading-relaxed text-slate-700"
                        >
                          {b.text}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    ref={contentTextareaRef}
                    rows={10}
                    required
                    value={form.contentMarkdown}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        contentMarkdown: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      isPublished: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Xuất bản công khai ngay trên /kien-thuc &amp; đưa vào /sitemap.xml
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? "Lưu thay đổi" : "Xuất bản bài viết"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
