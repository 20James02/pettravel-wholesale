import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  MAX_IMAGE_BYTES,
  detectImageType,
  uploadMediaImage,
} from "@/lib/media-storage";

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user || !hasPermission(user.role, "products:manage")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
