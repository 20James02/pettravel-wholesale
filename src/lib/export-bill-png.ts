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

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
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
          ? "Chờ xác nhận chuyển khoản"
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
 * Renders the approved PT.PET Order Reconciliation Bill format onto a 2x Retina Canvas
 * and triggers a crisp PNG download (works on Mobile & Desktop with zero external deps).
 */
export async function exportOrderBillPng(
  order: BillOrderData,
  brand: BillBrandInfo
) {
  const scale = 2;
  const W = 840;
  const PAD = 34;
  const INNER_W = W - PAD * 2;
  const ROW_H = 68;
  const totalUnits = order.items.reduce((s, it) => s + it.quantity, 0);
  const { paidAmount, remainingAmount, paymentLabel, statusLabel } =
    getBillPaymentInfo(order);

  // Dynamic total height based on number of items
  const HEADER_H = 128;
  const INFO_H = 104;
  const TABLE_HEAD_H = 40;
  const TABLE_H = TABLE_HEAD_H + order.items.length * ROW_H;
  const SUMMARY_H = 185;
  const FOOTER_H = 92;
  const H =
    8 +
    30 +
    HEADER_H +
    18 +
    INFO_H +
    20 +
    TABLE_H +
    20 +
    SUMMARY_H +
    20 +
    FOOTER_H +
    24;

  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Preload thumbnails in parallel
  const loadedImgs = await Promise.all(
    order.items.map((it) => loadImage(it.imageUrl || ""))
  );

  const fontSans =
    '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif';
  const fontMono = 'Consolas, "Courier New", monospace';

  // White paper background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Top teal gradient bar
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0f766e");
  grad.addColorStop(1, "#14b8a6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 8);

  let y = 36;

  // Brand logo box
  ctx.fillStyle = "#0f766e";
  roundRect(ctx, PAD, y, 46, 46, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 16px ${fontSans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PT.P", PAD + 23, y + 24);

  // Brand text
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 20px ${fontSans}`;
  ctx.fillText("PT.PET WHOLESALE", PAD + 58, y);

  ctx.fillStyle = "#475569";
  ctx.font = `500 12px ${fontSans}`;
  ctx.fillText("Kho Sỉ Phụ Kiện & Đồ Dùng Thú Cưng", PAD + 58, y + 25);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 11px ${fontSans}`;
  ctx.fillText(
    `Zalo / Hotline: ${brand.zaloPhone || brand.hotline || "0901 888 999"}`,
    PAD + 58,
    y + 42
  );

  // Right Document Meta
  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `800 17px ${fontSans}`;
  ctx.fillText("BILL ĐỐI CHIẾU CHI TIẾT ĐƠN HÀNG", W - PAD, y);

  ctx.fillStyle = "#0f172a";
  ctx.font = `700 13px ${fontMono}`;
  ctx.fillText(`Mã đơn: ${order.orderCode}`, W - PAD, y + 24);

  const nowStr = new Date().toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  ctx.fillStyle = "#475569";
  ctx.font = `500 12px ${fontSans}`;
  ctx.fillText(`Ngày lập bill: ${nowStr}`, W - PAD, y + 43);

  // Status Pill
  ctx.font = `700 11px ${fontSans}`;
  const pillW = ctx.measureText(statusLabel).width + 22;
  const pillX = W - PAD - pillW;
  const pillY = y + 64;
  ctx.fillStyle = order.status === "COMPLETED" ? "#ecfdf5" : "#f0fdfa";
  ctx.strokeStyle = order.status === "COMPLETED" ? "#a7f3d0" : "#99f6e4";
  ctx.lineWidth = 1;
  roundRect(ctx, pillX, pillY, pillW, 24, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = order.status === "COMPLETED" ? "#047857" : "#0f766e";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(statusLabel, pillX + pillW / 2, pillY + 12.5);

  y += HEADER_H - 12;
  ctx.strokeStyle = "#f1f5f9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  // Customer & Order Info Card
  y += 18;
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  roundRect(ctx, PAD, y, INNER_W, INFO_H, 12);
  ctx.fill();
  ctx.stroke();

  const customerName = order.user?.shopName
    ? `${order.user.shopName} — ${order.shippingName}`
    : order.shippingName;
  const orderDateStr = new Date(order.createdAt).toLocaleDateString("vi-VN");
  const shipLabel =
    order.shippingMethod === "BUS_CARGO"
      ? `Gửi chành xe${order.trackingNote ? ` (${order.trackingNote})` : ""}`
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
    ctx.font = `500 12px ${fontSans}`;
    ctx.fillStyle = "#64748b";
    ctx.fillText(label, x, ly);
    const lw = ctx.measureText(label).width;
    ctx.font = `700 12px ${fontSans}`;
    ctx.fillStyle = valColor;
    const truncated =
      ctx.measureText(val).width > maxW - lw
        ? `${val.slice(0, Math.max(10, Math.floor((maxW - lw) / 6.5)))}…`
        : val;
    ctx.fillText(truncated, x + lw, ly);
  };

  const col1X = PAD + 16;
  const col2X = PAD + 440;
  drawLabelValue(col1X, y + 16, "Khách hàng / Đại lý: ", customerName, 410);
  drawLabelValue(
    col1X,
    y + 42,
    "Số điện thoại / Zalo: ",
    order.zaloPhone || order.shippingPhone,
    410
  );
  drawLabelValue(
    col1X,
    y + 68,
    "Địa chỉ nhận hàng: ",
    order.shippingAddress || "—",
    410
  );

  drawLabelValue(col2X, y + 16, "Ngày đặt hàng: ", orderDateStr, 315);
  drawLabelValue(col2X, y + 42, "Vận chuyển: ", shipLabel, 315);
  drawLabelValue(
    col2X,
    y + 68,
    "Thanh toán: ",
    paymentLabel,
    315,
    paidAmount >= order.totalAmount ? "#047857" : "#0f172a"
  );

  // Product Table
  y += INFO_H + 20;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  roundRect(ctx, PAD, y, INNER_W, TABLE_H, 12);
  ctx.fill();
  ctx.stroke();

  // Table Header
  ctx.save();
  roundRect(ctx, PAD, y, INNER_W, TABLE_H, 12);
  ctx.clip();

  ctx.fillStyle = "#f0fdfa";
  ctx.fillRect(PAD, y, INNER_W, TABLE_HEAD_H);
  ctx.strokeStyle = "#ccfbf1";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, y + TABLE_HEAD_H);
  ctx.lineTo(PAD + INNER_W, y + TABLE_HEAD_H);
  ctx.stroke();

  // Column x coordinates (sum = 772 = INNER_W)
  const cStt = PAD + 22;
  const cImg = PAD + 74;
  const cName = PAD + 112;
  const cVar = PAD + 382;
  const cQty = PAD + 536;
  const cUnit = PAD + 648;
  const cTotal = PAD + INNER_W - 14;

  ctx.fillStyle = "#115e59";
  ctx.font = `800 10.5px ${fontSans}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText("STT", cStt, y + TABLE_HEAD_H / 2);
  ctx.fillText("ẢNH", cImg, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "left";
  ctx.fillText("TÊN SẢN PHẨM", cName, y + TABLE_HEAD_H / 2);
  ctx.fillText("PHÂN LOẠI", cVar, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "center";
  ctx.fillText("SỐ LƯỢNG", cQty, y + TABLE_HEAD_H / 2);
  ctx.textAlign = "right";
  ctx.fillText("ĐƠN GIÁ", cUnit, y + TABLE_HEAD_H / 2);
  ctx.fillText("THÀNH TIỀN", cTotal, y + TABLE_HEAD_H / 2);

  // Table Rows
  let ry = y + TABLE_HEAD_H;
  order.items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = "#fafcff";
      ctx.fillRect(PAD, ry, INNER_W, ROW_H);
    }
    if (idx > 0) {
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD, ry);
      ctx.lineTo(PAD + INNER_W, ry);
      ctx.stroke();
    }

    const midY = ry + ROW_H / 2;

    // STT
    ctx.fillStyle = "#64748b";
    ctx.font = `700 12px ${fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(idx + 1), cStt, midY);

    // Thumbnail
    const imgSize = 48;
    const imgX = cImg - imgSize / 2;
    const imgY = midY - imgSize / 2;
    ctx.save();
    roundRect(ctx, imgX, imgY, imgSize, imgSize, 9);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.clip();
    const imgEl = loadedImgs[idx];
    if (imgEl) {
      ctx.drawImage(imgEl, imgX, imgY, imgSize, imgSize);
    }
    ctx.restore();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    roundRect(ctx, imgX, imgY, imgSize, imgSize, 9);
    ctx.stroke();

    // Product Name + SKU
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 12.5px ${fontSans}`;
    const nameLines = wrapText(ctx, item.productName, 255, 2);
    const nameStartY = nameLines.length > 1 ? ry + 11 : ry + 16;
    nameLines.forEach((ln, li) => {
      ctx.fillText(ln, cName, nameStartY + li * 15);
    });
    const skuY = nameStartY + nameLines.length * 15 + 3;
    ctx.font = `700 10.5px ${fontMono}`;
    const skuW = ctx.measureText(item.sku).width + 10;
    ctx.fillStyle = "#f0fdfa";
    roundRect(ctx, cName, skuY, skuW, 17, 4);
    ctx.fill();
    ctx.fillStyle = "#0f766e";
    ctx.fillText(item.sku, cName + 5, skuY + 3);

    // Variant Chip
    ctx.font = `600 11px ${fontSans}`;
    const varLabel =
      item.variantName.length > 20
        ? `${item.variantName.slice(0, 19)}…`
        : item.variantName;
    const varW = Math.min(126, ctx.measureText(varLabel).width + 16);
    ctx.fillStyle = "#f1f5f9";
    roundRect(ctx, cVar, midY - 12, varW, 24, 7);
    ctx.fill();
    ctx.fillStyle = "#334155";
    ctx.textBaseline = "middle";
    ctx.fillText(varLabel, cVar + 8, midY + 0.5);

    // Qty
    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 13px ${fontSans}`;
    ctx.fillText(String(item.quantity), cQty, midY);

    // Unit Price
    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = `600 12px ${fontSans}`;
    ctx.fillText(formatVnd(item.unitPrice), cUnit, midY);

    // Line Total
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 12.5px ${fontSans}`;
    ctx.fillText(formatVnd(item.lineTotal), cTotal, midY);

    ry += ROW_H;
  });
  ctx.restore();

  // Bottom Summary Grid
  y += TABLE_H + 20;
  const leftBoxW = 392;
  const rightBoxX = PAD + leftBoxW + 18;
  const rightBoxW = INNER_W - leftBoxW - 18;

  // Left Note Box
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  roundRect(ctx, PAD, y, leftBoxW, 130, 12);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 12px ${fontSans}`;
  ctx.fillText("Ghi chú đối chiếu & hậu mãi:", PAD + 16, y + 14);

  ctx.fillStyle = "#475569";
  ctx.font = `500 11.5px ${fontSans}`;
  ctx.fillText(
    "• Phiếu dùng làm chứng từ đối chiếu hàng hóa sau khi giao xong.",
    PAD + 16,
    y + 36
  );
  ctx.fillText(
    `• Tổng số lượng thực giao: ${totalUnits} sản phẩm (${order.items.length} phân loại).`,
    PAD + 16,
    y + 56
  );
  ctx.fillText(
    `• Cần xuất HĐĐT (VAT) hoặc hỗ trợ, nhắn Zalo ${brand.zaloPhone || "0901 888 999"}`,
    PAD + 16,
    y + 76
  );
  ctx.fillText(`  kèm mã đơn ${order.orderCode}.`, PAD + 16, y + 94);

  // Right Summary Card
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  roundRect(ctx, rightBoxX, y, rightBoxW, SUMMARY_H, 12);
  ctx.fill();
  ctx.stroke();

  let sy = y + 14;
  const drawSumRow = (label: string, val: string, valColor = "#0f172a") => {
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.font = `500 12px ${fontSans}`;
    ctx.fillStyle = "#475569";
    ctx.fillText(label, rightBoxX + 16, sy);
    ctx.textAlign = "right";
    ctx.font = `700 12px ${fontSans}`;
    ctx.fillStyle = valColor;
    ctx.fillText(val, rightBoxX + rightBoxW - 16, sy);
    sy += 23;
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
    order.shippingFee > 0 ? formatVnd(order.shippingFee) : "Miễn phí"
  );

  // Teal Total Divider
  sy += 4;
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightBoxX + 16, sy);
  ctx.lineTo(rightBoxX + rightBoxW - 16, sy);
  ctx.stroke();

  sy += 10;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 13.5px ${fontSans}`;
  ctx.fillText("TỔNG TIỀN", rightBoxX + 16, sy + 10);

  ctx.textAlign = "right";
  ctx.fillStyle = "#0f766e";
  ctx.font = `900 20px ${fontSans}`;
  ctx.fillText(formatVnd(order.totalAmount), rightBoxX + rightBoxW - 16, sy + 10);

  // Paid Strip
  const stripY = y + SUMMARY_H - 38;
  ctx.fillStyle = "#ecfdf5";
  roundRect(ctx, rightBoxX + 14, stripY, rightBoxW - 28, 26, 7);
  ctx.fill();
  ctx.fillStyle = "#065f46";
  ctx.font = `700 11px ${fontSans}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(`Đã thanh toán: ${formatVnd(paidAmount)}`, rightBoxX + 24, stripY + 13);
  ctx.textAlign = "right";
  ctx.fillText(
    `Còn lại: ${formatVnd(remainingAmount)}`,
    rightBoxX + rightBoxW - 24,
    stripY + 13
  );

  // Footer
  y += SUMMARY_H + 20;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 11.5px ${fontSans}`;
  ctx.fillText(
    "Cảm ơn Quý Đại Lý đã tin tưởng nhập hàng tại PT.PET!",
    PAD,
    y + 38
  );
  ctx.fillStyle = "#64748b";
  ctx.font = `500 11px ${fontSans}`;
  ctx.fillText(
    "Chứng từ được xuất tự động từ hệ thống Kho Sỉ PT.PET.",
    PAD,
    y + 56
  );

  // Signature area
  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = `700 11.5px ${fontSans}`;
  ctx.fillText("Đại diện Đại lý / Người nhận", W - PAD - 95, y + 18);

  ctx.strokeStyle = "#94a3b8";
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(W - PAD - 190, y + 58);
  ctx.lineTo(W - PAD, y + 58);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#64748b";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText("Ký & ghi rõ họ tên", W - PAD - 95, y + 64);

  // Trigger download
  const dataUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `Bill-Doi-Chieu-${order.orderCode}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
