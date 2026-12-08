"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  CalendarClock,
  CalendarDays,
  ListFilter,
  Send,
  RefreshCw,
  Clock,
} from "lucide-react";

export type PublishMode = "PUBLISH_NOW" | "SCHEDULE" | "DRAFT";
export type PostLifecycleStatus = "PUBLISHED" | "SCHEDULED" | "DRAFT";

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
  scheduledAt?: string | null;
  publishedAt?: string | null;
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

/**
 * Formats an ISO UTC string (or Date) into `YYYY-MM-DDTHH:mm` locked to Vietnam Time (`Asia/Ho_Chi_Minh`, GMT+7).
 */
function toVnDatetimeLocal(input: string | Date): string {
  const dt = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(dt.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const hh = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hh}:${get("minute")}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` Vietnam wall-clock string (`GMT+7`) to an ISO UTC string.
 */
function vnDatetimeLocalToIso(vnLocal: string): string | null {
  const trimmed = vnLocal.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function getVnDateKey(input: string | Date): string {
  const dt = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

function formatVnScheduleFull(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("hour")}:${get("minute")} · ${get("day")}/${get("month")}/${get("year")}`;
}

function formatCountdown(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "";
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return "";
  const diff = target - nowMs;
  if (diff <= 0) return "Đến giờ xuất bản";
  const totalMins = Math.ceil(diff / 60_000);
  if (totalMins < 60) return `Còn ${totalMins} phút`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) {
    return mins > 0 ? `Còn ${hours}h ${mins}p` : `Còn ${hours} giờ`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `Còn ${days} ngày ${remHours}h` : `Còn ${days} ngày`;
}

function getPostStatus(
  post: Pick<AdminBlogPostDTO, "isPublished" | "scheduledAt">,
  nowMs: number
): PostLifecycleStatus {
  if (!post.isPublished) return "DRAFT";
  if (post.scheduledAt) {
    const ts = new Date(post.scheduledAt).getTime();
    if (!Number.isNaN(ts) && ts > nowMs) return "SCHEDULED";
  }
  return "PUBLISHED";
}

function buildVnPresetLocal(
  preset: "1H" | "TOMORROW_8" | "TOMORROW_1230" | "PLUS2_8" | "NEXT_MON_8"
): string {
  const now = new Date();
  if (preset === "1H") {
    const plus1h = new Date(now.getTime() + 60 * 60 * 1000);
    plus1h.setUTCMinutes(Math.ceil(plus1h.getUTCMinutes() / 5) * 5, 0, 0);
    return toVnDatetimeLocal(plus1h);
  }

  // Compute current calendar date in Vietnam (UTC+7)
  const vnNowKey = getVnDateKey(now); // YYYY-MM-DD
  const [y, m, d] = vnNowKey.split("-").map(Number);
  const baseUtcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

  let addDays = 1;
  let hhmm = "08:00";
  if (preset === "TOMORROW_8") {
    addDays = 1;
    hhmm = "08:00";
  } else if (preset === "TOMORROW_1230") {
    addDays = 1;
    hhmm = "12:30";
  } else if (preset === "PLUS2_8") {
    addDays = 2;
    hhmm = "08:00";
  } else if (preset === "NEXT_MON_8") {
    const dow = baseUtcNoon.getUTCDay(); // 0=Sun..6=Sat
    addDays = dow === 0 ? 1 : 8 - dow;
    hhmm = "08:00";
  }

  const target = new Date(baseUtcNoon.getTime() + addDays * 86_400_000);
  const yyyy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hhmm}`;
}

const DEFAULT_MARKDOWN = `## 1. Vì sao chủ Pet Shop cần chú ý điểm này?\nViết đoạn mở đầu ngắn gọn, đi thẳng vào vấn đề vận hành hoặc nhập hàng của Pet Shop.\n\n## 2. Gợi ý cơ cấu nhập sỉ thực chiến\n- Ưu tiên các mã quay vòng nhanh (size S–M–L hoặc phụ kiện thiết yếu).\n- Giữ tồn kho hợp lý, chia ngân sách theo từng nhóm sản phẩm.\n- Kiểm tra tồn kho live trước khi chốt đơn trên hệ thống sỉ.`;

function createEmptyForm(
  mode: PublishMode = "PUBLISH_NOW",
  scheduledLocal = ""
) {
  return {
    id: "",
    title: "",
    slug: "",
    coverImage: "",
    tag: "Kinh nghiệm Pet Shop",
    readMinutes: 4,
    relatedCategorySlug: "",
    description: "",
    contentMarkdown: DEFAULT_MARKDOWN,
    publishMode: mode,
    scheduledLocal: scheduledLocal || buildVnPresetLocal("TOMORROW_8"),
  };
}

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

const WEEKDAY_VN = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function AdminPostsClient({
  initialPosts,
  categories,
  builtInCount,
}: AdminPostsClientProps) {
  const [posts, setPosts] = useState<AdminBlogPostDTO[]>(initialPosts);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | PostLifecycleStatus
  >("ALL");
  const [activeView, setActiveView] = useState<"LIST" | "CALENDAR">("LIST");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(() => createEmptyForm());
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingDue, setSyncingDue] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const inlineFileRef = useRef<HTMLInputElement | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Tick every 30s so countdown badges stay fresh & auto-sync when a scheduled post hits due time
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const counts = useMemo(() => {
    let published = 0;
    let scheduled = 0;
    let draft = 0;
    for (const p of posts) {
      const st = getPostStatus(p, nowMs);
      if (st === "PUBLISHED") published++;
      else if (st === "SCHEDULED") scheduled++;
      else draft++;
    }
    return { published, scheduled, draft };
  }, [posts, nowMs]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      const st = getPostStatus(p, nowMs);
      if (statusFilter !== "ALL" && st !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tag.toLowerCase().includes(q)
      );
    });
  }, [posts, search, statusFilter, nowMs]);

  const scheduledQueue = useMemo(() => {
    return posts
      .filter((p) => getPostStatus(p, nowMs) === "SCHEDULED")
      .sort(
        (a, b) =>
          new Date(a.scheduledAt || 0).getTime() -
          new Date(b.scheduledAt || 0).getTime()
      );
  }, [posts, nowMs]);

  const calendarDays = useMemo(() => {
    const vnToday = getVnDateKey(new Date(nowMs));
    const [y, m, d] = vnToday.split("-").map(Number);
    const baseNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

    return Array.from({ length: 14 }, (_, idx) => {
      const dt = new Date(baseNoon.getTime() + idx * 86_400_000);
      const yyyy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(dt.getUTCDate()).padStart(2, "0");
      const dateKey = `${yyyy}-${mm}-${dd}`;
      const dowLabel = WEEKDAY_VN[dt.getUTCDay()];

      const dayPosts = posts.filter((p) => {
        const st = getPostStatus(p, nowMs);
        if (st === "SCHEDULED" && p.scheduledAt) {
          return getVnDateKey(p.scheduledAt) === dateKey;
        }
        if (st === "PUBLISHED") {
          return getVnDateKey(p.publishedAt || p.createdAt) === dateKey;
        }
        return false;
      });

      return {
        dateKey,
        dayLabel: `${dd}/${mm}`,
        dowLabel: idx === 0 ? "Hôm nay" : idx === 1 ? "Ngày mai" : dowLabel,
        isToday: idx === 0,
        scheduledCount: dayPosts.filter(
          (p) => getPostStatus(p, nowMs) === "SCHEDULED"
        ).length,
        publishedCount: dayPosts.filter(
          (p) => getPostStatus(p, nowMs) === "PUBLISHED"
        ).length,
        dayPosts,
      };
    });
  }, [posts, nowMs]);

  const openCreateModal = (
    mode: PublishMode = "PUBLISH_NOW",
    scheduledLocal?: string
  ) => {
    setForm(createEmptyForm(mode, scheduledLocal));
    setSlugTouched(false);
    setPreviewMode(false);
    setBanner(null);
    setModalOpen(true);
  };

  const openEditModal = (post: AdminBlogPostDTO, forceSchedule = false) => {
    const st = getPostStatus(post, Date.now());
    const mode: PublishMode = forceSchedule
      ? "SCHEDULE"
      : st === "SCHEDULED"
        ? "SCHEDULE"
        : st === "PUBLISHED"
          ? "PUBLISH_NOW"
          : "DRAFT";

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
      publishMode: mode,
      scheduledLocal: post.scheduledAt
        ? toVnDatetimeLocal(post.scheduledAt)
        : buildVnPresetLocal("TOMORROW_8"),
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

  const normalizeSavedPost = (raw: Record<string, unknown>): AdminBlogPostDTO => ({
    ...(raw as unknown as AdminBlogPostDTO),
    scheduledAt: raw.scheduledAt ? String(raw.scheduledAt) : null,
    publishedAt: raw.publishedAt ? String(raw.publishedAt) : null,
    createdAt: String(raw.createdAt),
    updatedAt: String(raw.updatedAt),
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    let scheduledIso: string | null = null;
    if (form.publishMode === "SCHEDULE") {
      scheduledIso = vnDatetimeLocalToIso(form.scheduledLocal);
      if (!scheduledIso) {
        setBanner({
          type: "error",
          text: "Vui lòng chọn ngày giờ hẹn đăng hợp lệ (theo giờ Việt Nam GMT+7).",
        });
        return;
      }
      if (new Date(scheduledIso).getTime() <= Date.now() + 15_000) {
        setBanner({
          type: "error",
          text: "Thời gian hẹn đăng phải lớn hơn thời điểm hiện tại.",
        });
        return;
      }
    }

    setSaving(true);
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
          publishMode: form.publishMode,
          scheduledAt: scheduledIso,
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

      const saved = normalizeSavedPost(data.post);
      setNowMs(Date.now());
      setPosts((prev) =>
        isEdit
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev]
      );
      setModalOpen(false);
      setBanner({
        type: "success",
        text:
          form.publishMode === "SCHEDULE"
            ? `Đã lên lịch tự động xuất bản "${saved.title}" vào lúc ${formatVnScheduleFull(
                saved.scheduledAt
              )} (GMT+7) & dịch sẵn 7 ngôn ngữ.`
            : form.publishMode === "DRAFT"
              ? `Đã lưu bản nháp "${saved.title}".`
              : `Đã xuất bản công khai "${saved.title}" lên /kien-thuc & sitemap.xml.`,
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

  const handleQuickPublishMode = async (
    post: AdminBlogPostDTO,
    nextMode: "PUBLISH_NOW" | "DRAFT"
  ) => {
    setActingId(post.id);
    try {
      const res = await fetch("/api/admin/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: post.id,
          publishMode: nextMode,
        }),
      });
      const data = await res.json();
      if (res.ok && data.post) {
        const saved = normalizeSavedPost(data.post);
        setNowMs(Date.now());
        setPosts((prev) => prev.map((p) => (p.id === post.id ? saved : p)));
        setBanner({
          type: "success",
          text:
            nextMode === "PUBLISH_NOW"
              ? `Đã xuất bản ngay bài viết "${saved.title}" lên /kien-thuc.`
              : `Đã chuyển bài viết "${saved.title}" về trạng thái Bản nháp.`,
        });
      }
    } finally {
      setActingId(null);
    }
  };

  const handleSyncDuePosts = async () => {
    setSyncingDue(true);
    setBanner(null);
    try {
      const cronRes = await fetch("/api/cron/publish-posts", {
        method: "POST",
      });
      const cronData = await cronRes.json();
      const listRes = await fetch("/api/admin/posts");
      const listData = await listRes.json();
      if (listRes.ok && Array.isArray(listData.posts)) {
        setPosts(listData.posts.map(normalizeSavedPost));
      }
      setNowMs(Date.now());
      setBanner({
        type: "success",
        text:
          cronData?.promotedCount > 0
            ? `Đã tự động xuất bản ${cronData.promotedCount} bài viết đến hạn lên /kien-thuc & sitemap.xml.`
            : "Đã kiểm tra lịch đăng: chưa có bài hẹn giờ nào đến hạn xuất bản.",
      });
    } catch {
      setBanner({
        type: "error",
        text: "Không thể đồng bộ danh sách bài hẹn giờ lúc này.",
      });
    } finally {
      setSyncingDue(false);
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
            Quản lý &amp; Lên lịch Bài viết SEO (/kien-thuc)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Xuất bản ngay hoặc hẹn giờ tự động đăng theo múi giờ Việt Nam (
            <code className="rounded bg-slate-100 px-1 py-0.5">GMT+7</code>),
            dịch sẵn 7 ngôn ngữ ASEAN &amp; tự động cập nhật{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">
              /sitemap.xml
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingDue}
            onClick={handleSyncDuePosts}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:border-teal-500 hover:text-teal-700 disabled:opacity-60"
            title="Kiểm tra và kích hoạt ngay các bài hẹn giờ đã đến hạn"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingDue ? "animate-spin" : ""}`}
            />
            Đồng bộ lịch
          </button>
          <Link
            href="/kien-thuc"
            target="_blank"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:border-teal-500 hover:text-teal-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Xem Cẩm nang
          </Link>
          <button
            type="button"
            onClick={() => openCreateModal("SCHEDULE")}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
          >
            <CalendarClock className="h-4 w-4" />
            Hẹn giờ bài mới
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("PUBLISH_NOW")}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white shadow-xs hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Viết bài mới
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
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-emerald-700">
            Đang xuất bản (DB)
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-800">
            {counts.published}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700/80">
            + {builtInCount} bài trụ cột mặc định
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-indigo-700">
            <span>Đang hẹn giờ đăng</span>
            <CalendarClock className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-900">
            {counts.scheduled}
          </div>
          <div className="mt-0.5 text-[11px] text-indigo-700/80">
            Tự động mở đúng giây (GMT+7)
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-amber-700">
            Bản nháp (Đang ẩn)
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-800">
            {counts.draft}
          </div>
          <div className="mt-0.5 text-[11px] text-amber-700/80">
            Chưa công khai trên Google
          </div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
          <div className="text-[11px] font-bold uppercase text-teal-700">
            Tổng bài trên /kien-thuc
          </div>
          <div className="mt-1 text-2xl font-bold text-teal-800">
            {counts.published + builtInCount}
          </div>
          <div className="mt-0.5 text-[11px] text-teal-700/80">
            Đã đồng bộ /sitemap.xml
          </div>
        </div>
      </div>

      {/* View Switcher + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveView("LIST")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
              activeView === "LIST"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <ListFilter className="h-3.5 w-3.5" />
            Danh sách bài viết ({posts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView("CALENDAR")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
              activeView === "CALENDAR"
                ? "bg-indigo-700 text-white"
                : "bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Lịch đăng 14 ngày &amp; Hàng đợi ({counts.scheduled})
          </button>
        </div>

        {activeView === "LIST" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `Tất cả (${posts.length})` },
                {
                  id: "PUBLISHED",
                  label: `Đang xuất bản (${counts.published})`,
                },
                {
                  id: "SCHEDULED",
                  label: `Hẹn giờ (${counts.scheduled})`,
                },
                { id: "DRAFT", label: `Bản nháp (${counts.draft})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-8 rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                  statusFilter === tab.id
                    ? "bg-teal-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* CALENDAR / 14-DAY SCHEDULE QUEUE VIEW */}
      {activeView === "CALENDAR" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Lịch phủ nội dung 14 ngày tới (Giờ Việt Nam GMT+7)
                </h2>
                <p className="text-xs text-slate-500">
                  Bấm vào bất kỳ ngày nào để lên lịch bài mới vào khung giờ vàng{" "}
                  <b>08:00 sáng</b> ngày đó.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {calendarDays.map((day) => (
                <div
                  key={day.dateKey}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-xs transition-colors ${
                    day.scheduledCount > 0
                      ? "border-indigo-300 bg-indigo-50/40"
                      : day.isToday
                        ? "border-teal-300 bg-teal-50/30"
                        : "border-slate-200 bg-slate-50/40"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-bold ${
                          day.isToday ? "text-teal-800" : "text-slate-500"
                        }`}
                      >
                        {day.dowLabel}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {day.dayLabel}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1">
                      {day.scheduledCount > 0 && (
                        <div className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          ⏰ {day.scheduledCount} bài hẹn đăng
                        </div>
                      )}
                      {day.publishedCount > 0 && (
                        <div className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          ✓ {day.publishedCount} bài đã đăng
                        </div>
                      )}
                      {day.scheduledCount === 0 && day.publishedCount === 0 && (
                        <div className="text-[11px] text-slate-400">
                          Trống lịch
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openCreateModal(
                        "SCHEDULE",
                        day.isToday
                          ? buildVnPresetLocal("1H")
                          : `${day.dateKey}T08:00`
                      )
                    }
                    className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1 text-[11px] font-bold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                  >
                    <Plus className="h-3 w-3" /> Hẹn bài
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Upcoming Scheduled Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 text-indigo-700" />
              Hàng đợi bài viết chờ tự động xuất bản ({scheduledQueue.length})
            </h2>

            {scheduledQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
                <CalendarClock className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-bold text-slate-700">
                  Chưa có bài viết nào trong hàng đợi hẹn giờ
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Bạn có thể soạn sẵn 3–5 bài viết cuối tuần và hẹn giờ tự động
                  đăng đều đặn vào 08:00 sáng các ngày trong tuần để Google
                  index ổn định.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal("SCHEDULE")}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-700 px-4 text-xs font-bold text-white hover:bg-indigo-800"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Lên lịch bài viết đầu tiên
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {scheduledQueue.map((post) => (
                  <div
                    key={post.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/30 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {post.coverImage ? (
                        <img
                          src={post.coverImage}
                          alt={post.title}
                          className="h-11 w-20 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-[10px] text-slate-400">
                          16:9
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Clock className="h-3 w-3" />
                            {formatVnScheduleFull(post.scheduledAt)} (GMT+7)
                          </span>
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                            {formatCountdown(post.scheduledAt, nowMs)}
                          </span>
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                            {post.tag}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm">
                          {post.title}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/kien-thuc/${post.slug}?preview=1`}
                        target="_blank"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Xem thử
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEditModal(post, true)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:border-teal-500 hover:text-teal-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Đổi giờ / Sửa
                      </button>
                      <button
                        type="button"
                        disabled={actingId === post.id}
                        onClick={() =>
                          handleQuickPublishMode(post, "PUBLISH_NOW")
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        <Send className="h-3 w-3" />
                        Đăng ngay
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* LIST / TABLE VIEW */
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
              Hiển thị <b>{filteredPosts.length}</b> / {posts.length} bài viết
            </span>
          </div>

          {filteredPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-12 text-center">
              <FileText className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-700">
                {posts.length === 0
                  ? "Chưa có bài viết tự tạo nào trong cơ sở dữ liệu"
                  : "Không có bài viết nào khớp bộ lọc hiện tại"}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Bấm <b>Hẹn giờ bài mới</b> hoặc <b>Viết bài mới</b> để lên lịch
                xuất bản tự động lên{" "}
                <Link
                  href="/kien-thuc"
                  className="font-bold text-teal-700 underline"
                >
                  /kien-thuc
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                    <th className="px-3 py-2.5">Tiêu đề &amp; Đường dẫn</th>
                    <th className="px-3 py-2.5">Chuyên mục</th>
                    <th className="px-3 py-2.5">Trạng thái &amp; Lịch đăng</th>
                    <th className="px-3 py-2.5">Cập nhật</th>
                    <th className="px-3 py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPosts.map((post) => {
                    const status = getPostStatus(post, nowMs);
                    return (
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
                            <div className="min-w-0 max-w-md">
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
                          {status === "SCHEDULED" ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900">
                                <CalendarClock className="h-3 w-3 text-indigo-700" />
                                Hẹn giờ: {formatVnScheduleFull(post.scheduledAt)}
                              </span>
                              <div className="pl-1 text-[11px] font-semibold text-indigo-700">
                                {formatCountdown(post.scheduledAt, nowMs)} (GMT+7)
                              </div>
                            </div>
                          ) : status === "PUBLISHED" ? (
                            <button
                              type="button"
                              disabled={actingId === post.id}
                              onClick={() =>
                                handleQuickPublishMode(post, "DRAFT")
                              }
                              title="Bấm để ẩn tạm về Bản nháp"
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 transition-colors hover:bg-emerald-200"
                            >
                              <Eye className="h-3 w-3" /> Đang xuất bản
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={actingId === post.id}
                              onClick={() =>
                                handleQuickPublishMode(post, "PUBLISH_NOW")
                              }
                              title="Bấm để xuất bản công khai ngay"
                              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition-colors hover:bg-slate-200"
                            >
                              <EyeOff className="h-3 w-3" /> Bản nháp
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-500">
                          {formatDateVN(post.updatedAt)}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {status === "SCHEDULED" && (
                              <button
                                type="button"
                                disabled={actingId === post.id}
                                onClick={() =>
                                  handleQuickPublishMode(post, "PUBLISH_NOW")
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                                title="Bỏ chờ hẹn giờ và đăng công khai ngay"
                              >
                                <Send className="h-3 w-3" />
                                Đăng ngay
                              </button>
                            )}
                            <Link
                              href={
                                status === "PUBLISHED"
                                  ? `/kien-thuc/${post.slug}`
                                  : `/kien-thuc/${post.slug}?preview=1`
                              }
                              target="_blank"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                              title={
                                status === "PUBLISHED"
                                  ? "Xem bài viết live"
                                  : "Xem trước nội bộ (?preview=1)"
                              }
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => openEditModal(post)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                              title="Chỉnh sửa & Hẹn giờ đăng"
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit / Schedule Popup Modal */}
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
                {form.id
                  ? "Chỉnh sửa & Lên lịch bài viết SEO"
                  : "Viết & Lên lịch bài viết SEO mới"}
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
              {/* Publishing Mode Selector */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <label className="mb-2 block font-bold text-slate-800">
                  Chế độ xuất bản bài viết *
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        publishMode: "PUBLISH_NOW",
                      }))
                    }
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition-all ${
                      form.publishMode === "PUBLISH_NOW"
                        ? "border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <Send className="h-4 w-4 shrink-0 text-teal-700" />
                    <div>
                      <div className="font-bold">Đăng ngay</div>
                      <div className="text-[10px] text-slate-500">
                        Lên sóng tức thì
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        publishMode: "SCHEDULE",
                        scheduledLocal:
                          prev.scheduledLocal ||
                          buildVnPresetLocal("TOMORROW_8"),
                      }))
                    }
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition-all ${
                      form.publishMode === "SCHEDULE"
                        ? "border-indigo-600 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <CalendarClock className="h-4 w-4 shrink-0 text-indigo-700" />
                    <div>
                      <div className="font-bold">Hẹn giờ đăng</div>
                      <div className="text-[10px] text-slate-500">
                        Tự động mở (GMT+7)
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        publishMode: "DRAFT",
                      }))
                    }
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition-all ${
                      form.publishMode === "DRAFT"
                        ? "border-amber-600 bg-amber-50 text-amber-950 ring-1 ring-amber-600"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <EyeOff className="h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <div className="font-bold">Lưu bản nháp</div>
                      <div className="text-[10px] text-slate-500">
                        Ẩn, sửa tiếp sau
                      </div>
                    </div>
                  </button>
                </div>

                {form.publishMode === "SCHEDULE" && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-indigo-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-indigo-950">
                        Thời điểm tự động xuất bản (Giờ Việt Nam — GMT+7) *
                      </label>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                        Tự động dịch sẵn 7 ngôn ngữ trước giờ đăng
                      </span>
                    </div>

                    <input
                      type="datetime-local"
                      required={form.publishMode === "SCHEDULE"}
                      value={form.scheduledLocal}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          scheduledLocal: e.target.value,
                        }))
                      }
                      className="h-10 w-full rounded-xl border border-indigo-300 px-3 font-mono text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Chọn nhanh:
                      </span>
                      {[
                        { id: "1H", label: "Sau 1 giờ" },
                        { id: "TOMORROW_8", label: "Sáng mai 08:00" },
                        { id: "TOMORROW_1230", label: "Trưa mai 12:30" },
                        { id: "PLUS2_8", label: "+2 ngày (08:00)" },
                        { id: "NEXT_MON_8", label: "Thứ Hai tới (08:00)" },
                      ].map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              scheduledLocal: buildVnPresetLocal(
                                p.id as
                                  | "1H"
                                  | "TOMORROW_8"
                                  | "TOMORROW_1230"
                                  | "PLUS2_8"
                                  | "NEXT_MON_8"
                              ),
                            }))
                          }
                          className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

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
                    setForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Tóm tắt ngắn nội dung bài viết hiển thị trên Google Search và thẻ bài viết..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-bold text-slate-700">
                    Nội dung bài viết (<code>## Mục</code>,{" "}
                    <code>- Ý chính</code>, <code>![Chú thích](url)</code>) *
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
                      {previewMode
                        ? "Quay lại soạn thảo"
                        : "Xem trước bài viết"}
                    </button>
                  </div>
                </div>

                {previewMode ? (
                  <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    {parsePreviewMarkdown(form.contentMarkdown).map(
                      (b, idx) => {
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
                                className="max-h-56 w-full bg-slate-50 object-contain"
                              />
                              {b.caption && (
                                <figcaption className="border-t border-slate-100 px-3 py-1.5 text-center text-[11px] text-slate-500 italic">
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
                      }
                    )}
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
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-5 text-xs font-bold text-white shadow-xs disabled:opacity-60 ${
                    form.publishMode === "SCHEDULE"
                      ? "bg-indigo-700 hover:bg-indigo-800"
                      : form.publishMode === "DRAFT"
                        ? "bg-amber-700 hover:bg-amber-800"
                        : "bg-teal-700 hover:bg-teal-800"
                  }`}
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.publishMode === "SCHEDULE"
                    ? "Xác nhận hẹn giờ đăng"
                    : form.publishMode === "DRAFT"
                      ? "Lưu bản nháp"
                      : form.id
                        ? "Lưu & Xuất bản"
                        : "Xuất bản ngay"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
