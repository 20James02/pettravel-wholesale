import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { getClientMeta } from "@/lib/security";

export const maxDuration = 60;

const importSchema = z.object({
  csvText: z.string().min(5).max(2_000_000),
  dryRun: z.boolean().optional().default(true),
});

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function normalizeHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

/**
 * Safely parses integer price/stock cells without 100x decimal inflation (e.g. "150000.00" -> 150000).
 * Returns { empty: true } when blank, { value: number } when valid, or { invalid: true } on bad text.
 */
function parseIntCellSafe(
  raw: string | undefined
): { empty?: true; invalid?: true; value?: number } {
  if (raw === undefined) return { empty: true };
  const trimmed = raw.replace(/^'/, "").replace(/[₫đ\s]/gi, "").trim();
  if (!trimmed) return { empty: true };

  // Handle decimal format like "150000.00" or "150000.5"
  if (/^-?\d+\.\d{1,2}$/.test(trimmed)) {
    const n = Math.round(Number(trimmed));
    return Number.isFinite(n) ? { value: n } : { invalid: true };
  }
  // Handle Vietnamese/US thousands separators like "150,000" or "150.000"
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(trimmed)) {
    const n = parseInt(trimmed.replace(/[.,]/g, ""), 10);
    return Number.isFinite(n) ? { value: n } : { invalid: true };
  }
  if (/^-?\d+$/.test(trimmed)) {
    const n = parseInt(trimmed, 10);
    return Number.isFinite(n) ? { value: n } : { invalid: true };
  }
  return { invalid: true };
}

function resolveStockStatus(qty: number): string {
  if (qty <= 0) return "OUT_OF_STOCK";
  if (qty <= 10) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminPermission("products:manage");
    if (auth.response) return auth.response;

    const isSuperAdmin = auth.user.role === "ADMIN";
    const body = await request.json();
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "File CSV không hợp lệ hoặc vượt quá 2MB" },
        { status: 400 }
      );
    }

    const { dryRun } = parsed.data;
    // Strip UTF-8 BOM before parsing so quoted headers like \uFEFF"SKU" parse cleanly
    const cleanText = parsed.data.csvText
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");

    const rawLines = cleanText
      .split("\n")
      .filter((l) => l.trim().length > 0);

    if (rawLines.length < 2) {
      return NextResponse.json(
        { error: "File cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu" },
        { status: 400 }
      );
    }
    if (rawLines.length > 5001) {
      return NextResponse.json(
        { error: "Tối đa 5.000 dòng mỗi lần nhập" },
        { status: 400 }
      );
    }

    const headerLine = rawLines[0];
    const delimiter = headerLine.includes("\t")
      ? "\t"
      : headerLine.split(";").length > headerLine.split(",").length
        ? ";"
        : ",";

    const headers = parseCsvLine(headerLine, delimiter).map(normalizeHeader);
    const skuIdx = headers.findIndex((h) => h === "sku" || h === "masku");
    const priceIdx = headers.findIndex(
      (h) => h === "giasi" || h === "wholesaleprice" || h === "price"
    );
    const costIdx = headers.findIndex(
      (h) => h === "giavon" || h === "costprice" || h === "cost"
    );
    const stockIdx = headers.findIndex(
      (h) => h === "tonkho" || h === "stockqty" || h === "stock" || h === "sl"
    );

    if (skuIdx === -1) {
      return NextResponse.json(
        { error: "Thiếu cột SKU trong dòng tiêu đề file CSV" },
        { status: 400 }
      );
    }
    if (stockIdx === -1 && (!isSuperAdmin || (priceIdx === -1 && costIdx === -1))) {
      return NextResponse.json(
        {
          error: isSuperAdmin
            ? "File cần có ít nhất 1 cột cập nhật: GiaSi (giá sỉ), TonKho (tồn kho) hoặc GiaVon (giá vốn)"
            : "Tài khoản Thủ kho chỉ được phép nhập cột TonKho (tồn kho)",
        },
        { status: 400 }
      );
    }

    const rowMap = new Map<
      string,
      {
        sku: string;
        wholesalePrice: number | null;
        costPrice: number | null;
        stockQty: number | null;
      }
    >();
    const errors: string[] = [];

    for (let i = 1; i < rawLines.length; i++) {
      const cells = parseCsvLine(rawLines[i], delimiter);
      const sku = (cells[skuIdx] || "").replace(/^'/, "").trim();
      if (!sku) continue;

      const pCell =
        isSuperAdmin && priceIdx >= 0
          ? parseIntCellSafe(cells[priceIdx])
          : { empty: true as const };
      const cCell =
        isSuperAdmin && costIdx >= 0
          ? parseIntCellSafe(cells[costIdx])
          : { empty: true as const };
      const sCell = stockIdx >= 0 ? parseIntCellSafe(cells[stockIdx]) : { empty: true as const };

      if (pCell.invalid) {
        errors.push(`Dòng ${i + 1} (${sku}): Giá sỉ không phải số hợp lệ ("${cells[priceIdx]}")`);
        continue;
      }
      if (cCell.invalid) {
        errors.push(`Dòng ${i + 1} (${sku}): Giá vốn không phải số hợp lệ ("${cells[costIdx]}")`);
        continue;
      }
      if (sCell.invalid) {
        errors.push(`Dòng ${i + 1} (${sku}): Tồn kho không phải số hợp lệ ("${cells[stockIdx]}")`);
        continue;
      }

      const wholesalePrice = pCell.value ?? null;
      const costPrice = cCell.value ?? null;
      const stockQty = sCell.value ?? null;

      if (wholesalePrice !== null && (wholesalePrice < 1000 || wholesalePrice > 500_000_000)) {
        errors.push(`Dòng ${i + 1} (${sku}): Giá sỉ không hợp lệ (${wholesalePrice})`);
        continue;
      }
      if (costPrice !== null && (costPrice < 0 || costPrice > 500_000_000)) {
        errors.push(`Dòng ${i + 1} (${sku}): Giá vốn không hợp lệ (${costPrice})`);
        continue;
      }
      if (stockQty !== null && (stockQty < 0 || stockQty > 1_000_000)) {
        errors.push(`Dòng ${i + 1} (${sku}): Tồn kho không hợp lệ (${stockQty})`);
        continue;
      }

      rowMap.set(sku.toUpperCase(), {
        sku,
        wholesalePrice,
        costPrice,
        stockQty,
      });
    }

    // Case-insensitive SKU lookup on PostgreSQL
    const existing = await prisma.productVariant.findMany({
      where: {
        sku: {
          in: Array.from(rowMap.values()).map((r) => r.sku),
          mode: "insensitive",
        },
      },
      select: {
        id: true,
        sku: true,
        wholesalePrice: true,
        costPrice: true,
        stockQty: true,
      },
    });
    const existingBySku = new Map(existing.map((e) => [e.sku.toUpperCase(), e]));

    const updates: Array<{
      id: string;
      sku: string;
      before: { wholesalePrice: number; costPrice: number; stockQty: number };
      after: { wholesalePrice: number; costPrice: number; stockQty: number };
      data: Record<string, unknown>;
    }> = [];
    const notFoundSkus: string[] = [];

    for (const [key, row] of rowMap.entries()) {
      const cur = existingBySku.get(key);
      if (!cur) {
        notFoundSkus.push(row.sku);
        continue;
      }
      const data: Record<string, unknown> = {};
      const nextPrice =
        isSuperAdmin && row.wholesalePrice !== null
          ? row.wholesalePrice
          : cur.wholesalePrice;
      const nextCost =
        isSuperAdmin && row.costPrice !== null ? row.costPrice : cur.costPrice;
      const nextStock = row.stockQty !== null ? row.stockQty : cur.stockQty;

      if (isSuperAdmin && nextPrice !== cur.wholesalePrice) data.wholesalePrice = nextPrice;
      if (isSuperAdmin && nextCost !== cur.costPrice) data.costPrice = nextCost;
      if (nextStock !== cur.stockQty) {
        data.stockQty = nextStock;
        data.stockStatus = resolveStockStatus(nextStock);
      }

      if (Object.keys(data).length > 0) {
        updates.push({
          id: cur.id,
          sku: cur.sku,
          before: {
            wholesalePrice: cur.wholesalePrice,
            costPrice: isSuperAdmin ? cur.costPrice : 0,
            stockQty: cur.stockQty,
          },
          after: {
            wholesalePrice: nextPrice,
            costPrice: isSuperAdmin ? nextCost : 0,
            stockQty: nextStock,
          },
          data,
        });
      }
    }

    if (dryRun) {
      return NextResponse.json({
        ok: true,
        dryRun: true,
        matchedCount: existing.length,
        changedCount: updates.length,
        notFoundCount: notFoundSkus.length,
        notFoundSkus: notFoundSkus.slice(0, 20),
        errors: errors.slice(0, 20),
        preview: updates.slice(0, 30).map((u) => ({
          sku: u.sku,
          before: u.before,
          after: u.after,
        })),
      });
    }

    // Apply in fast transactional batches
    const CHUNK = 150;
    for (let i = 0; i < updates.length; i += CHUNK) {
      const slice = updates.slice(i, i + CHUNK);
      await prisma.$transaction(
        slice.map((u) =>
          prisma.productVariant.update({
            where: { id: u.id },
            data: u.data,
          })
        )
      );
    }

    const { ipAddress, userAgent } = getClientMeta(request);
    await recordAuditLog({
      actorUserId: auth.user.id,
      action: "ADMIN_IMPORTED_INVENTORY",
      ipAddress,
      userAgent,
      metadata: {
        updatedCount: updates.length,
        notFoundCount: notFoundSkus.length,
        errorCount: errors.length,
      },
    });

    return NextResponse.json({
      ok: true,
      dryRun: false,
      updatedCount: updates.length,
      notFoundCount: notFoundSkus.length,
      errors: errors.slice(0, 20),
    });
  } catch (err) {
    console.error("POST /api/admin/inventory/import error:", err);
    return NextResponse.json(
      { error: "Không thể nhập dữ liệu CSV" },
      { status: 500 }
    );
  }
}
