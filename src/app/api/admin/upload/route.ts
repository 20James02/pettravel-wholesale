import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  MAX_IMAGE_BYTES,
  detectImageType,
  uploadMediaImage,
} from "@/lib/media-storage";

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const rl = checkRateLimit(`admin-upload:${auth.user.id}`, 30, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Tải ảnh quá nhanh, vui lòng thử lại sau ít phút" },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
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

    const result = await uploadMediaImage(buffer, "products");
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
