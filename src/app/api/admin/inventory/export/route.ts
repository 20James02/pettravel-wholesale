import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { escapeCsvCell, getClientMeta } from "@/lib/security";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const isSuperAdmin = auth.user.role === "ADMIN";
    const { searchParams } = new URL(request.url);
    const categoryId = (searchParams.get("categoryId") || "").trim();

    const variants = await prisma.productVariant.findMany({
      where: {
        isActive: true,
        product: {
          isActive: true,
          ...(categoryId && categoryId !== "ALL" ? { categoryId } : {}),
        },
      },
      include: {
        product: {
          select: {
            code: true,
            name: true,
            category: { select: { name: true } },
          },
        },
      },
      orderBy: [{ product: { code: "asc" } }, { sku: "asc" }],
    });

    const headers = isSuperAdmin
      ? [
          "SKU",
          "MaSP",
          "TenSanPham",
          "DanhMuc",
          "MauSac",
          "Size",
          "GiaSi",
          "GiaVon",
          "TonKho",
          "TrangThai",
        ]
      : [
          "SKU",
          "MaSP",
          "TenSanPham",
          "DanhMuc",
          "MauSac",
          "Size",
          "GiaSi",
          "TonKho",
          "TrangThai",
        ];

    const lines = [headers.join(",")];
    for (const v of variants) {
      const cells = isSuperAdmin
        ? [
            v.sku,
            v.product.code,
            v.product.name,
            v.product.category.name,
            v.color,
            v.size,
            v.wholesalePrice,
            v.costPrice,
            v.stockQty,
            v.stockStatus,
          ]
        : [
            v.sku,
            v.product.code,
            v.product.name,
            v.product.category.name,
            v.color,
            v.size,
            v.wholesalePrice,
            v.stockQty,
            v.stockStatus,
          ];
      lines.push(cells.map(escapeCsvCell).join(","));
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_EXPORTED_INVENTORY",
      ipAddress,
      userAgent,
      metadata: { rowCount: variants.length, categoryId: categoryId || "ALL" },
    });

    // UTF-8 BOM so Microsoft Excel opens Vietnamese text cleanly
    const csv = "\uFEFF" + lines.join("\r\n");
    const dateTag = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="lyepet-inventory-${dateTag}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/admin/inventory/export error:", err);
    return NextResponse.json(
      { error: "Không thể xuất file kho hàng" },
      { status: 500 }
    );
  }
}
