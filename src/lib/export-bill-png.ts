"use client";

import { formatVnd } from "@/lib/text";

export interface BillOrderItem {
  id: string;
  sku: string;
  productName: string;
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
}

export interface BillExportOptions {
  showImages?: boolean;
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
      const timer = setTimeout(() => resolve(null), 4000);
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

    // External image (e.g. Cloudflare R2): fetch via CORS into a local Blob URL
    // so the canvas stays 100% untainted even if the browser cached a non-CORS response.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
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

export function getBillPaymentInfo(order: BillOrderData) {
  const paidAmount =
    order.paymentStatus === "PAID" || order.status === "COMPLETED"
      ? order.totalAmount
      : order.paymentStatus === "DEPOSIT_PAID"
        ? Math.min(order.depositAmount, order.totalAmount)
        : 0;
  const remainingAmount = Math.max(0, order.totalAmount - paidAmount);
  const paymentLabel =
    paidAmount >= order.totalAmount
      ? "Đã thanh toán 100%"
      : order.paymentStatus === "DEPOSIT_PAID"
        ? `Đã nhận cọc (${formatVnd(paidAmount)})`
        : order.paymentStatus === "AWAITING_CONFIRMATION"
          ? "Chờ chốt giao dịch qua Zalo"
          : "Chưa thanh toán";

  const statusLabel =
    order.status === "COMPLETED"
      ? "✓ Đã giao hàng hoàn tất"
      : order.status === "SHIPPED"
        ? "Đang giao hàng"
        : order.status === "PACKING"
          ? "Đang đóng gói"
          : order.status === "CONFIRMED"
            ? "Đã xác nhận đơn"
            : order.status === "CANCELLED"
              ? "Đã hủy"
              : "Chờ xác nhận";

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
  const W = 820;
  const PAD = 24;
  const INNER_W = W - PAD * 2;
  const ROW_H = showImages ? 36 : 28;
  const totalUnits = order.items.reduce((s, it) => s + it.quantity, 0);
  const { statusLabel } = getBillPaymentInfo(order);

  // Compact vertical rhythm
  const TOP_BAR_H = 6;
  const HEADER_H = 74;
  const INFO_H = 68;
  const TABLE_HEAD_H = 30;
  const TABLE_H = TABLE_HEAD_H + order.items.length * ROW_H;
  const SUMMARY_H = order.discountAmount > 0 ? 128 : 110;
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
  const [logoImg, loadedImgs] = await Promise.all([
    loadSafeCanvasImage("/brand-logo.png"),
    showImages
      ? Promise.all(order.items.map((it) => loadSafeCanvasImage(it.imageUrl || "")))
      : Promise.resolve(order.items.map(() => null)),
  ]);

  const fontSans =
    '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif';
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
  ctx.fillText("Tổng kho Phụ Kiện Thú Cưng", PAD + 52, y + 20);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(
    `Zalo / Hotline: ${brand.zaloPhone || brand.hotline || "0901 888 999"}`,
    PAD + 52,
    y + 35
  );

  // Right Document Meta
  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `800 14.5px ${fontSans}`;
  ctx.fillText("BILL ĐỐI CHIẾU ĐƠN HÀNG", W - PAD, y);

  ctx.fillStyle = "#0f172a";
  ctx.font = `700 12px ${fontMono}`;
  ctx.fillText(`Mã đơn: ${order.orderCode}`, W - PAD, y + 19);

  const nowStr = new Date().toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  ctx.fillStyle = "#475569";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(
    `Lập bill: ${nowStr}  ·  ${statusLabel.replace(/^✓\s*/, "")}`,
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
  const orderDateStr = new Date(order.createdAt).toLocaleDateString("vi-VN");
  const shipLabel =
    order.shippingMethod === "BUS_CARGO"
      ? `Chành xe${order.trackingNote ? ` (${order.trackingNote})` : ""}`
      : `Giao tận nơi${order.trackingNote ? ` (${order.trackingNote})` : ""}`;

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
  drawLabelValue(col1X, y + 10, "Khách hàng: ", customerName, 424);
  drawLabelValue(
    col1X,
    y + 28,
    "SĐT / Zalo: ",
    order.zaloPhone || order.shippingPhone,
    424
  );
  drawLabelValue(
    col1X,
    y + 46,
    "Địa chỉ: ",
    order.shippingAddress || "—",
    424
  );

  drawLabelValue(col2X, y + 10, "Ngày đặt: ", orderDateStr, 312);
  drawLabelValue(col2X, y + 28, "Vận chuyển: ", shipLabel, 312);
  drawLabelValue(
    col2X,
    y + 46,
    "Tổng hàng: ",
    `${order.items.length} mã · ${totalUnits} SP`,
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
  ctx.fillText("STT", cStt, y + TABLE_HEAD_H / 2);
  if (showImages) {
    ctx.fillText("ẢNH", cImg, y + TABLE_HEAD_H / 2);
  }
  ctx.textAlign = "left";
  ctx.fillText("MÃ SP", cCode, y + TABLE_HEAD_H / 2);
  ctx.fillText("PHÂN LOẠI", cVar, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "center";
  ctx.fillText("SL", cQty, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "right";
  ctx.fillText("ĐƠN GIÁ", cUnit, y + TABLE_HEAD_H / 2);
  ctx.fillText("THÀNH TIỀN", cTotal, y + TABLE_HEAD_H / 2);

  // Table Rows (single-line high density, SKU instead of long name)
  let ry = y + TABLE_HEAD_H;
  order.items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(PAD, ry, INNER_W, ROW_H);
    }
    if (idx > 0) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(PAD, ry);
      ctx.lineTo(PAD + INNER_W, ry);
      ctx.stroke();
    }

    const midY = ry + ROW_H / 2;

    // STT
    ctx.fillStyle = "#64748b";
    ctx.font = `600 11px ${fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(idx + 1), cStt, midY);

    // Compact Thumbnail (26x26)
    if (showImages) {
      const imgSize = 26;
      const imgX = cImg - imgSize / 2;
      const imgY = midY - imgSize / 2;
      ctx.save();
      roundRect(ctx, imgX, imgY, imgSize, imgSize, 5);
      ctx.fillStyle = "#f1f5f9";
      ctx.fill();
      ctx.clip();
      const imgEl = loadedImgs[idx];
      if (imgEl) {
        ctx.drawImage(imgEl, imgX, imgY, imgSize, imgSize);
      }
      ctx.restore();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.75;
      roundRect(ctx, imgX, imgY, imgSize, imgSize, 5);
      ctx.stroke();
    }

    // SKU / Product Code (replaces long product name)
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#0f766e";
    ctx.font = `700 11.5px ${fontMono}`;
    const codeMaxW = cVar - cCode - 10;
    ctx.fillText(truncateText(ctx, item.sku || "—", codeMaxW), cCode, midY);

    // Variant
    ctx.fillStyle = "#334155";
    ctx.font = `600 11px ${fontSans}`;
    const varMaxW = cQty - 26 - cVar;
    ctx.fillText(
      truncateText(ctx, item.variantName || "Mặc định", varMaxW),
      cVar,
      midY
    );

    // Qty
    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 11.5px ${fontSans}`;
    ctx.fillText(String(item.quantity), cQty, midY);

    // Unit Price
    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = `500 11px ${fontSans}`;
    ctx.fillText(formatVnd(item.unitPrice), cUnit, midY);

    // Line Total
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 11.5px ${fontSans}`;
    ctx.fillText(formatVnd(item.lineTotal), cTotal, midY);

    ry += ROW_H;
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
  ctx.fillText("Ghi chú đối chiếu:", PAD + 12, y + 10);

  ctx.fillStyle = "#475569";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(
    "• Phiếu dùng để đối chiếu mã hàng & số lượng thực giao.",
    PAD + 12,
    y + 28
  );
  ctx.fillText(
    `• Tổng thực giao: ${totalUnits} sản phẩm (${order.items.length} phân loại).`,
    PAD + 12,
    y + 45
  );
  ctx.fillText(
    `• Hỗ trợ HĐĐT (VAT) / kiểm tra hàng: Zalo ${brand.zaloPhone || "0901 888 999"}`,
    PAD + 12,
    y + 62
  );
  ctx.fillText(`  (kèm mã đơn ${order.orderCode}).`, PAD + 12, y + 78);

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
    ctx.font = `500 11px ${fontSans}`;
    ctx.fillStyle = "#475569";
    ctx.fillText(label, rightBoxX + 12, sy);
    ctx.textAlign = "right";
    ctx.font = `700 11px ${fontSans}`;
    ctx.fillStyle = valColor;
    ctx.fillText(val, rightBoxX + rightBoxW - 12, sy);
    sy += 18;
  };

  drawSumRow("Tổng số lượng", `${totalUnits} sản phẩm`);
  drawSumRow("Tạm tính tiền hàng", formatVnd(order.subtotal));
  if (order.discountAmount > 0) {
    drawSumRow(
      `Giảm giá${order.voucherCode ? ` (${order.voucherCode})` : ""}`,
      `-${formatVnd(order.discountAmount)}`,
      "#059669"
    );
  }
  drawSumRow(
    "Phí vận chuyển",
    order.shippingFee > 0 ? formatVnd(order.shippingFee) : "Báo sau qua Zalo"
  );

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
  ctx.font = `800 12px ${fontSans}`;
  ctx.fillText("TỔNG TIỀN", rightBoxX + 12, sy + 4);

  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `900 17px ${fontSans}`;
  ctx.fillText(formatVnd(order.totalAmount), rightBoxX + rightBoxW - 12, sy + 4);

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
  ctx.fillText(
    "Cảm ơn Quý Đại Lý đã tin tưởng nhập hàng tại LyePet WholeSale!",
    PAD,
    y + 20
  );
  ctx.fillStyle = "#64748b";
  ctx.font = `500 10px ${fontSans}`;
  ctx.fillText(
    "Chứng từ được xuất tự động từ hệ thống Kho Sỉ LyePet WholeSale.",
    PAD,
    y + 36
  );

  // Signature area
  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = `700 10.5px ${fontSans}`;
  ctx.fillText("Đại diện Đại lý / Người nhận", W - PAD - 85, y + 10);

  ctx.strokeStyle = "#94a3b8";
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(W - PAD - 170, y + 42);
  ctx.lineTo(W - PAD, y + 42);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 9.5px ${fontSans}`;
  ctx.fillText("Ký & ghi rõ họ tên", W - PAD - 85, y + 47);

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
