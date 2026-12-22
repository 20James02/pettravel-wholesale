"use client";

import {
  DEFAULT_USD_RATE,
  formatDateTimeVN,
  formatDateVN,
  formatPriceByLocale,
  formatVnd,
} from "@/lib/text";
import type { Locale } from "@/lib/i18n/config";
import { getExtendedStrings } from "@/lib/i18n/extended-strings";
import { groupOrderItems } from "@/lib/order-grouping";

export interface BillOrderItem {
  id: string;
  sku: string;
  productId?: string | null;
  productCode?: string;
  productName: string;
  productImageUrl?: string;
  categoryId?: string | null;
  categoryName?: string;
  categorySortOrder?: number;
  variantSortOrder?: number;
  variantName: string;
  imageUrl?: string;
  packUnit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface BillOrderData {
  id: string;
  orderCode: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  shippingMethod: string;
  trackingNote?: string;
  shippingName: string;
  shippingPhone: string;
  zaloPhone?: string;
  shippingAddress: string;
  subtotal: number;
  discountAmount: number;
  voucherCode?: string;
  shippingFee: number;
  totalAmount: number;
  depositAmount: number;
  codAmount?: number;
  contactChannel?: string;
  orderLocale?: string;
  createdAt: string;
  user?: {
    shopName?: string;
    fullName?: string;
  };
  items: BillOrderItem[];
}

export interface BillBrandInfo {
  zaloPhone: string;
  hotline: string;
  whatsappPhone?: string;
  isWhatsApp?: boolean;
}

export interface BillExportOptions {
  showImages?: boolean;
  locale?: Locale;
  usdRate?: number;
}

/**
 * Loads an image safely into a CORS-clean blob URL so drawing onto <canvas>
 * can NEVER taint the canvas and break PNG export.
 */
async function loadSafeCanvasImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;

  const loadFromUrl = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (withCors) img.crossOrigin = "anonymous";
      const timer = setTimeout(() => resolve(null), 8000);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });

  try {
    // Same-origin or data URL: load directly
    const isSameOrigin =
      src.startsWith("/") ||
      src.startsWith("data:") ||
      (typeof window !== "undefined" && src.startsWith(window.location.origin));

    if (isSameOrigin) {
      return await loadFromUrl(src, false);
    }

    // External image (e.g. Cloudflare R2 without CORS headers):
    // 1. Load via our same-origin SSRF-safe /api/media-proxy so canvas stays 100% untainted
    const proxyUrl = `/api/media-proxy?url=${encodeURIComponent(src)}`;
    const proxied = await loadFromUrl(proxyUrl, false);
    if (proxied) return proxied;

    // 2. Fallback: direct CORS fetch into Blob URL (for non-R2 HTTPS hosts that support CORS)
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(src, {
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await loadFromUrl(objectUrl, false);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return `${text.slice(0, Math.max(1, lo))}…`;
}

export function getBillPaymentInfo(
  order: BillOrderData,
  locale: Locale = "vi"
) {
  const b = getExtendedStrings(locale).bill;
  const paidAmount =
    order.paymentStatus === "PAID" || order.status === "COMPLETED"
      ? order.totalAmount
      : order.paymentStatus === "DEPOSIT_PAID" || order.depositAmount > 0
        ? Math.min(order.depositAmount, order.totalAmount)
        : 0;
  const remainingAmount = Math.max(0, order.totalAmount - paidAmount);
  const paymentLabel =
    paidAmount >= order.totalAmount
      ? b.statusCompleted
      : paidAmount > 0
        ? `${b.depositPaidLabel} (${formatVnd(paidAmount)})`
        : b.statusPending;

  const statusLabel =
    order.status === "COMPLETED"
      ? `✓ ${b.statusCompleted}`
      : order.status === "SHIPPED"
        ? b.statusShipped
        : order.status === "PACKING"
          ? b.statusPacking
          : order.status === "CONFIRMED"
            ? b.statusConfirmed
            : order.status === "CANCELLED"
              ? b.statusCancelled
              : b.statusPending;

  return { paidAmount, remainingAmount, paymentLabel, statusLabel };
}

/**
 * Renders the compact PDF-style LyePet WholeSale Reconciliation Bill onto a
 * high-DPI Canvas and triggers a reliable Blob PNG download (zero external deps).
 */
export async function exportOrderBillPng(
  order: BillOrderData,
  brand: BillBrandInfo,
  options: BillExportOptions = {}
) {
  const showImages = options.showImages !== false;
  const locale: Locale = options.locale || "vi";
  const usdRate = options.usdRate || DEFAULT_USD_RATE;
  const b = getExtendedStrings(locale).bill;
  const isWa =
    Boolean(brand.isWhatsApp) ||
    locale !== "vi" ||
    order.contactChannel === "WHATSAPP";
  const fmtMoney = (amt: number) => formatPriceByLocale(amt, locale, usdRate);
  const W = 820;
  const PAD = 24;
  const INNER_W = W - PAD * 2;
  const ROW_H = showImages ? 38 : 34;
  const totalUnits = order.items.reduce((s, it) => s + it.quantity, 0);
  const { paidAmount, remainingAmount, statusLabel } = getBillPaymentInfo(
    order,
    locale
  );

  // Group items by Category -> Product -> Variant (exact order)
  const groupedCategories = groupOrderItems(order.items);
  const CAT_ROW_H = 24;
  const PROD_ROW_H = 34;
  const VAR_ROW_H = 26;
  type DrawRow =
    | { kind: "category"; name: string; productCount: number; totalQty: number }
    | {
        kind: "product";
        prodNo: number;
        code: string;
        name: string;
        imageUrl: string;
        totalQty: number;
        variantCount: number;
        totalAmount: number;
      }
    | { kind: "variant"; item: BillOrderItem };

  const drawRows: DrawRow[] = [];
  let prodCounter = 0;
  for (const cat of groupedCategories) {
    drawRows.push({
      kind: "category",
      name: cat.categoryName,
      productCount: cat.productCount,
      totalQty: cat.totalQty,
    });
    for (const prod of cat.products) {
      prodCounter += 1;
      drawRows.push({
        kind: "product",
        prodNo: prodCounter,
        code: prod.productCode,
        name: prod.productName,
        imageUrl: prod.productImageUrl,
        totalQty: prod.totalQty,
        variantCount: prod.items.length,
        totalAmount: prod.totalAmount,
      });
      for (const it of prod.items) {
        drawRows.push({ kind: "variant", item: it });
      }
    }
  }

  // Compact vertical rhythm
  const TOP_BAR_H = 6;
  const HEADER_H = 74;
  const INFO_H = 68;
  const TABLE_HEAD_H = 30;
  const TABLE_H =
    TABLE_HEAD_H +
    drawRows.reduce(
      (sum, r) =>
        sum +
        (r.kind === "category"
          ? CAT_ROW_H
          : r.kind === "product"
            ? PROD_ROW_H
            : VAR_ROW_H),
      0
    );
  const extraRows =
    (order.discountAmount > 0 ? 1 : 0) +
    (paidAmount > 0 ? 1 : 0) +
    (paidAmount > 0 && remainingAmount > 0 ? 1 : 0);
  const SUMMARY_H = 114 + extraRows * 18;
  const FOOTER_H = 66;

  const H =
    TOP_BAR_H +
    18 +
    HEADER_H +
    12 +
    INFO_H +
    14 +
    TABLE_H +
    14 +
    SUMMARY_H +
    14 +
    FOOTER_H +
    16;

  // Compute safe DPR scale so very long orders never exceed browser canvas limits
  const maxPixels = 15_000_000;
  const maxHeight = 14_000;
  const safeScale = Math.max(
    1,
    Math.min(
      2,
      Math.sqrt(maxPixels / (W * H)),
      maxHeight / H
    )
  );
  const scale = Math.round(safeScale * 10) / 10;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ tạo ảnh Canvas.");
  }

  ctx.scale(scale, scale);

  // Preload brand logo & product thumbnails safely (CORS-clean)
  const uniqueImgUrls = showImages
    ? Array.from(
        new Set(
          drawRows
            .filter((r): r is Extract<DrawRow, { kind: "product" }> => r.kind === "product")
            .map((r) => r.imageUrl)
            .filter(Boolean)
        )
      )
    : [];
  const [logoImg, loadedImgEntries] = await Promise.all([
    loadSafeCanvasImage("/brand-logo.png"),
    Promise.all(
      uniqueImgUrls.map(async (u) => [u, await loadSafeCanvasImage(u)] as const)
    ),
  ]);
  const imgMap = new Map<string, HTMLImageElement | null>(loadedImgEntries);

  const fontSans =
    '"Be Vietnam Pro", "Segoe UI", "Leelawadee UI", "Khmer UI", "Noto Sans Thai", "Noto Sans Khmer", "Noto Sans Lao", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif';
  const fontMono = 'Consolas, "Courier New", monospace';

  // White paper background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Top teal accent bar
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0f766e");
  grad.addColorStop(1, "#14b8a6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, TOP_BAR_H);

  let y = TOP_BAR_H + 18;

  // Brand logo (42x42)
  const logoSize = 42;
  if (logoImg) {
    ctx.save();
    roundRect(ctx, PAD, y, logoSize, logoSize, 9);
    ctx.clip();
    ctx.drawImage(logoImg, PAD, y, logoSize, logoSize);
    ctx.restore();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    roundRect(ctx, PAD, y, logoSize, logoSize, 9);
    ctx.stroke();
  } else {
    ctx.fillStyle = "#0f766e";
    roundRect(ctx, PAD, y, logoSize, logoSize, 9);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 13px ${fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LP", PAD + logoSize / 2, y + logoSize / 2 + 1);
  }

  // Brand text
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 16px ${fontSans}`;
  ctx.fillText("LyePet WholeSale", PAD + 52, y);

  ctx.fillStyle = "#475569";
  ctx.font = `500 11px ${fontSans}`;
  ctx.fillText(b.brandSubtitle, PAD + 52, y + 20);

  const contactDisplay = isWa
    ? `WhatsApp: ${brand.whatsappPhone || "+84868247625"}`
    : `Zalo / Hotline: ${brand.zaloPhone || brand.hotline || "0868247625"}`;
  ctx.fillStyle = "#64748b";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(contactDisplay, PAD + 52, y + 35);

  // Right Document Meta
  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `800 14.5px ${fontSans}`;
  ctx.fillText(b.billTitle, W - PAD, y);

  ctx.fillStyle = "#0f172a";
  ctx.font = `700 12px ${fontMono}`;
  ctx.fillText(`${b.orderCodeLabel}: ${order.orderCode}`, W - PAD, y + 19);

  const nowStr = formatDateTimeVN(new Date());
  ctx.fillStyle = "#475569";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(
    `${b.issuedAtLabel}: ${nowStr}  ·  ${statusLabel.replace(/^✓\s*/, "")}`,
    W - PAD,
    y + 37
  );

  y += HEADER_H - 12;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  // Customer & Order Info Bar
  y += 12;
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  roundRect(ctx, PAD, y, INNER_W, INFO_H, 8);
  ctx.fill();
  ctx.stroke();

  const customerName = order.user?.shopName
    ? `${order.user.shopName} — ${order.shippingName}`
    : order.shippingName;
  const orderDateStr = formatDateVN(order.createdAt);
  const shipLabel =
    order.shippingMethod === "BUS_CARGO"
      ? `${b.shipCargo}${order.trackingNote ? ` (${order.trackingNote})` : ""}`
      : `${b.shipDelivery}${order.trackingNote ? ` (${order.trackingNote})` : ""}`;

  const drawLabelValue = (
    x: number,
    ly: number,
    label: string,
    val: string,
    maxW: number,
    valColor = "#0f172a"
  ) => {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `500 11px ${fontSans}`;
    ctx.fillStyle = "#64748b";
    ctx.fillText(label, x, ly);
    const lw = ctx.measureText(label).width;
    ctx.font = `700 11px ${fontSans}`;
    ctx.fillStyle = valColor;
    ctx.fillText(truncateText(ctx, val, Math.max(40, maxW - lw)), x + lw, ly);
  };

  const col1X = PAD + 12;
  const col2X = PAD + 448;
  drawLabelValue(col1X, y + 10, `${b.customerLabel}: `, customerName, 424);
  drawLabelValue(
    col1X,
    y + 28,
    `${b.contactLabel}: `,
    order.zaloPhone || order.shippingPhone,
    424
  );
  drawLabelValue(
    col1X,
    y + 46,
    `${b.addressLabel}: `,
    order.shippingAddress || "—",
    424
  );

  drawLabelValue(col2X, y + 10, `${b.orderDateLabel}: `, orderDateStr, 312);
  drawLabelValue(col2X, y + 28, `${b.shippingLabel}: `, shipLabel, 312);
  drawLabelValue(
    col2X,
    y + 46,
    `${b.totalItemsLabel}: `,
    `${order.items.length} ${b.skusUnit} · ${totalUnits} ${b.pcsUnit}`,
    312,
    "#0f766e"
  );

  // Compact Product Table
  y += INFO_H + 14;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  roundRect(ctx, PAD, y, INNER_W, TABLE_H, 8);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  roundRect(ctx, PAD, y, INNER_W, TABLE_H, 8);
  ctx.clip();

  ctx.fillStyle = "#f0fdfa";
  ctx.fillRect(PAD, y, INNER_W, TABLE_HEAD_H);
  ctx.strokeStyle = "#99f6e4";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y + TABLE_HEAD_H);
  ctx.lineTo(PAD + INNER_W, y + TABLE_HEAD_H);
  ctx.stroke();

  // Column x coordinates (INNER_W = 772)
  const cStt = PAD + 20;
  const cImg = PAD + 56;
  const cCode = showImages ? PAD + 84 : PAD + 46;
  const cVar = showImages ? PAD + 276 : PAD + 258;
  const cQty = PAD + 528;
  const cUnit = PAD + 644;
  const cTotal = PAD + INNER_W - 12;

  ctx.fillStyle = "#115e59";
  ctx.font = `800 10px ${fontSans}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(b.colNo, cStt, y + TABLE_HEAD_H / 2);
  if (showImages) {
    ctx.fillText(b.colPhoto, cImg, y + TABLE_HEAD_H / 2);
  }
  ctx.textAlign = "left";
  ctx.fillText(b.colProductSku, cCode, y + TABLE_HEAD_H / 2);
  ctx.fillText(b.colVariant, cVar, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "center";
  ctx.fillText(b.colQty, cQty, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "right";
  ctx.fillText(b.colUnitPrice, cUnit, y + TABLE_HEAD_H / 2);
  ctx.fillText(b.colLineTotal, cTotal, y + TABLE_HEAD_H / 2);

  // Grouped Table Rows: Category -> Product -> Variant
  let ry = y + TABLE_HEAD_H;
  drawRows.forEach((row, idx) => {
    const rowH =
      row.kind === "category"
        ? CAT_ROW_H
        : row.kind === "product"
          ? PROD_ROW_H
          : VAR_ROW_H;
    const midY = ry + rowH / 2;

    if (row.kind === "category") {
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(PAD, ry, INNER_W, rowH);
      if (idx > 0) {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD, ry);
        ctx.lineTo(PAD + INNER_W, ry);
        ctx.stroke();
      }
      ctx.fillStyle = "#334155";
      ctx.font = `800 10px ${fontSans}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(row.name.toUpperCase(), PAD + 12, midY);

      ctx.fillStyle = "#0f766e";
      ctx.textAlign = "right";
      ctx.fillText(
        `${row.productCount} ${locale === "vi" ? "mẫu" : "styles"} · ${row.totalQty} ${b.pcsUnit}`,
        cTotal,
        midY
      );
    } else if (row.kind === "product") {
      ctx.fillStyle = "#f0fdfa";
      ctx.fillRect(PAD, ry, INNER_W, rowH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(PAD, ry);
      ctx.lineTo(PAD + INNER_W, ry);
      ctx.stroke();

      // Product No
      ctx.fillStyle = "#0f766e";
      ctx.font = `800 11px ${fontSans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(row.prodNo), cStt, midY);

      // Thumbnail
      if (showImages) {
        const imgSize = 26;
        const imgX = cImg - imgSize / 2;
        const imgY = midY - imgSize / 2;
        ctx.save();
        roundRect(ctx, imgX, imgY, imgSize, imgSize, 5);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.clip();
        const imgEl = row.imageUrl ? imgMap.get(row.imageUrl) : null;
        if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
          // Center-crop (object-cover) so non-square product photos never stretch
          const side = Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
          const sx = (imgEl.naturalWidth - side) / 2;
          const sy = (imgEl.naturalHeight - side) / 2;
          ctx.drawImage(imgEl, sx, sy, side, side, imgX, imgY, imgSize, imgSize);
        }
        ctx.restore();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 0.75;
        roundRect(ctx, imgX, imgY, imgSize, imgSize, 5);
        ctx.stroke();
      }

      // Product Code + Name
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const prodMaxW = cQty - 32 - cCode;
      const titleStr = row.code ? `[${row.code}] ${row.name}` : row.name;
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 11px ${fontSans}`;
      ctx.fillText(truncateText(ctx, titleStr, prodMaxW), cCode, midY);

      // Product Total Qty
      ctx.textAlign = "center";
      ctx.fillStyle = "#0f766e";
      ctx.font = `800 11.5px ${fontSans}`;
      ctx.fillText(String(row.totalQty), cQty, midY);

      // Variant count hint
      ctx.textAlign = "right";
      ctx.fillStyle = "#64748b";
      ctx.font = `600 9.5px ${fontSans}`;
      ctx.fillText(
        `${row.variantCount} ${locale === "vi" ? "phân loại" : "var"}`,
        cUnit,
        midY
      );

      // Product Subtotal
      ctx.fillStyle = "#115e59";
      ctx.font = `800 11px ${fontSans}`;
      ctx.fillText(fmtMoney(row.totalAmount), cTotal, midY);
    } else {
      const item = row.item;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(PAD, ry, INNER_W, rowH);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(PAD, ry);
      ctx.lineTo(PAD + INNER_W, ry);
      ctx.stroke();

      // Tree arrow
      ctx.fillStyle = "#94a3b8";
      ctx.font = `600 10px ${fontSans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("↳", cStt, midY);

      // SKU
      ctx.textAlign = "left";
      ctx.fillStyle = "#64748b";
      ctx.font = `600 10px ${fontMono}`;
      const codeMaxW = cVar - cCode - 10;
      ctx.fillText(truncateText(ctx, item.sku || "—", codeMaxW), cCode + 6, midY);

      // Variant Name
      ctx.fillStyle = "#1e293b";
      ctx.font = `600 10.5px ${fontSans}`;
      const varMaxW = cQty - 26 - cVar;
      ctx.fillText(
        truncateText(
          ctx,
          item.variantName || (locale === "vi" ? "Mặc định" : "Standard"),
          varMaxW
        ),
        cVar,
        midY
      );

      // Qty
      ctx.textAlign = "center";
      ctx.fillStyle = "#0f172a";
      ctx.font = `800 11px ${fontSans}`;
      ctx.fillText(String(item.quantity), cQty, midY);

      // Unit Price
      ctx.textAlign = "right";
      ctx.fillStyle = "#475569";
      ctx.font = `500 10px ${fontSans}`;
      ctx.fillText(fmtMoney(item.unitPrice), cUnit, midY);

      // Line Total
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 10.5px ${fontSans}`;
      ctx.fillText(fmtMoney(item.lineTotal), cTotal, midY);
    }

    ry += rowH;
  });
  ctx.restore();

  // Bottom Summary Grid
  y += TABLE_H + 14;
  const leftBoxW = 412;
  const rightBoxX = PAD + leftBoxW + 14;
  const rightBoxW = INNER_W - leftBoxW - 14;

  // Left Note Box
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  roundRect(ctx, PAD, y, leftBoxW, SUMMARY_H, 8);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 11px ${fontSans}`;
  ctx.fillText(b.notesTitle, PAD + 12, y + 10);

  ctx.fillStyle = "#475569";
  ctx.font = `500 10px ${fontSans}`;
  ctx.fillText(truncateText(ctx, b.note1, leftBoxW - 24), PAD + 12, y + 28);
  ctx.fillText(
    `${b.note2Prefix}: ${totalUnits} ${b.pcsUnit} (${order.items.length} ${b.skusUnit}).`,
    PAD + 12,
    y + 45
  );
  ctx.fillText(
    truncateText(
      ctx,
      `${b.note3Prefix}: ${contactDisplay} (${order.orderCode}).`,
      leftBoxW - 24
    ),
    PAD + 12,
    y + 62
  );
  if (locale !== "vi") {
    ctx.fillText(
      truncateText(ctx, `• ${b.usdApproxNote}`, leftBoxW - 24),
      PAD + 12,
      y + 79
    );
  }

  // Right Summary Card
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  roundRect(ctx, rightBoxX, y, rightBoxW, SUMMARY_H, 8);
  ctx.fill();
  ctx.stroke();

  let sy = y + 10;
  const drawSumRow = (label: string, val: string, valColor = "#0f172a") => {
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.font = `500 10.5px ${fontSans}`;
    ctx.fillStyle = "#475569";
    ctx.fillText(label, rightBoxX + 12, sy);
    ctx.textAlign = "right";
    ctx.font = `700 10.5px ${fontSans}`;
    ctx.fillStyle = valColor;
    ctx.fillText(val, rightBoxX + rightBoxW - 12, sy);
    sy += 18;
  };

  drawSumRow(b.totalQtyLabel, `${totalUnits} ${b.pcsUnit}`);
  drawSumRow(b.subtotalLabel, fmtMoney(order.subtotal));
  if (order.discountAmount > 0) {
    drawSumRow(
      `${b.discountLabel}${order.voucherCode ? ` (${order.voucherCode})` : ""}`,
      `-${fmtMoney(order.discountAmount)}`,
      "#059669"
    );
  }
  drawSumRow(
    b.shippingFeeLabel,
    order.shippingFee > 0
      ? fmtMoney(order.shippingFee)
      : isWa
        ? b.shippingQuotedWa
        : b.shippingQuotedZalo
  );
  if (paidAmount > 0) {
    drawSumRow(b.depositPaidLabel, fmtMoney(paidAmount), "#059669");
  }
  if (paidAmount > 0 && remainingAmount > 0) {
    drawSumRow(b.remainingCodLabel, fmtMoney(remainingAmount), "#b45309");
  }

  // Teal Total Divider
  sy += 3;
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rightBoxX + 12, sy);
  ctx.lineTo(rightBoxX + rightBoxW - 12, sy);
  ctx.stroke();

  sy += 12;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 11.5px ${fontSans}`;
  ctx.fillText(b.grandTotalLabel, rightBoxX + 12, sy + 4);

  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `900 15px ${fontSans}`;
  ctx.fillText(fmtMoney(order.totalAmount), rightBoxX + rightBoxW - 12, sy + 4);

  // Footer
  y += SUMMARY_H + 14;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 11px ${fontSans}`;
  ctx.fillText(b.thankYouLine, PAD, y + 20);
  ctx.fillStyle = "#64748b";
  ctx.font = `500 10px ${fontSans}`;
  ctx.fillText(b.autoGeneratedLine, PAD, y + 36);

  // Signature area
  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = `700 10.5px ${fontSans}`;
  ctx.fillText(b.receiverSignTitle, W - PAD - 85, y + 10);

  ctx.strokeStyle = "#94a3b8";
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(W - PAD - 170, y + 42);
  ctx.lineTo(W - PAD, y + 42);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 9.5px ${fontSans}`;
  ctx.fillText(b.receiverSignSub, W - PAD - 85, y + 47);

  // Trigger reliable Blob download (works for large bills on Chrome/Edge/Safari/Mobile)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png")
  );

  const fileName = `Bill-Doi-Chieu-${order.orderCode}.png`;
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return;
  }

  // Fallback if toBlob returns null
  const dataUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
