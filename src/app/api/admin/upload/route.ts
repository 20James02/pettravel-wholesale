import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  MAX_IMAGE_BYTES,
  detectImageType,
  uploadMediaImage,
} from "@/lib/media-storage";

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      user.status !== "ACTIVE" ||
      user.mustChangePassword ||
      (!hasPermission(user.role, "products:manage") &&
        !hasPermission(user.role, "settings:manage") &&
        !hasPermission(user.role, "marketing:manage"))
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền tải ảnh lên" },
        { status: 403 }
      );
    }

    const rl = checkRateLimit(`admin-upload:${user.id}`, 30, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Tải ảnh quá nhanh, vui lòng thử lại sau ít phút" },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const rawFolder = String(formData.get("folder") || "products").trim();
    const folder: "products" | "branding" | "blog" =
      rawFolder === "branding"
        ? "branding"
        : rawFolder === "blog"
          ? "blog"
          : "products";
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp hình ảnh" },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Ảnh phải có dung lượng tối đa 5MB" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!detectImageType(buffer)) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP hợp lệ" },
        { status: 400 }
      );
    }

    const result = await uploadMediaImage(buffer, folder);
    return NextResponse.json({
      ok: true,
      url: result.url,
      backend: result.backend,
    });
  } catch (err) {
    console.error("POST /api/admin/upload error:", err);
    return NextResponse.json(
      { error: "Không thể tải ảnh lên Cloudflare R2" },
      { status: 500 }
    );
  }
}
