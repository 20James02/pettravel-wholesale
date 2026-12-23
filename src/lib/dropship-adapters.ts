export type AdapterPlatform =
  | "pancake"
  | "nhanh"
  | "shopify"
  | "tiktok"
  | "shopee";

export const SUPPORTED_ADAPTER_PLATFORMS: AdapterPlatform[] = [
  "pancake",
  "nhanh",
  "shopify",
  "tiktok",
  "shopee",
];

export function isSupportedAdapterPlatform(raw: string): raw is AdapterPlatform {
  return (SUPPORTED_ADAPTER_PLATFORMS as string[]).includes(raw.toLowerCase());
}

export interface AdapterPlatformInfo {
  id: AdapterPlatform;
  name: string;
  badge: string;
  badgeCls: string;
  eventsSupported: string;
  setupSteps: string[];
}

export const ADAPTER_PLATFORM_LIST: AdapterPlatformInfo[] = [
  {
    id: "pancake",
    name: "Pancake POS",
    badge: "POS Việt Nam",
    badgeCls: "bg-blue-50 text-blue-800 border-blue-200",
    eventsSupported: "Tạo đơn mới · Cập nhật vận đơn · Tự động hủy đơn",
    setupSteps: [
      "Vào Pancake POS → Cấu hình → Webhook → Thêm Webhook mới.",
      "Dán Webhook URL bên dưới (thay YOUR_API_KEY bằng API Key đã cấp).",
      "Chọn sự kiện Đơn hàng (Order Created / Order Updated) và bấm Lưu.",
    ],
  },
  {
    id: "nhanh",
    name: "Nhanh.vn",
    badge: "POS / Đa kênh",
    badgeCls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    eventsSupported: "orderAdd (Tạo đơn) · orderUpdate (Hủy / Cập nhật mã vận đơn)",
    setupSteps: [
      "Vào Nhanh.vn → Cài đặt → Kết nối API / Webhook.",
      "Dán Webhook URL vào mục URL nhận dữ liệu đơn hàng.",
      "Bật sự kiện orderAdd & orderUpdate. Nếu mã SP khác LyePet, thêm ở Bảng Map SKU bên dưới.",
    ],
  },
  {
    id: "shopify",
    name: "Shopify",
    badge: "Global E-Commerce",
    badgeCls: "bg-lime-50 text-lime-800 border-lime-200",
    eventsSupported: "orders/create · orders/cancelled (chuẩn Shopify Webhook)",
    setupSteps: [
      "Vào Shopify Admin → Settings → Notifications → Webhooks → Create webhook.",
      "Chọn Event: 'Order creation' (và tạo thêm 1 webhook cho 'Order cancellation'), Format: JSON.",
      "Dán Webhook URL bên dưới → Save. Đảm bảo SKU trên Shopify trùng LyePet hoặc đã Map SKU.",
    ],
  },
  {
    id: "tiktok",
    name: "TikTok Shop",
    badge: "Sàn TMĐT",
    badgeCls: "bg-slate-900 text-white border-slate-900",
    eventsSupported: "Đơn chờ giao (AWAITING_SHIPMENT) · Kèm mã vận đơn & tem sàn · Hủy đơn",
    setupSteps: [
      "Gắn URL Adapter vào hệ thống quản lý gian hàng / Partner App / n8n nhận đơn TikTok Shop.",
      "Gửi nguyên cấu trúc JSON đơn hàng TikTok Shop (order_id, recipient_address, line_items[].seller_sku, tracking_number, shipping_label_url).",
      "Hệ thống tự trừ kho, ghi công nợ và đưa file tem vận đơn TikTok về màn hình kho LyePet.",
    ],
  },
  {
    id: "shopee",
    name: "Shopee",
    badge: "Sàn TMĐT",
    badgeCls: "bg-orange-50 text-orange-800 border-orange-200",
    eventsSupported: "Đơn READY_TO_SHIP / PROCESSED · Kèm mã vận đơn & tem sàn · Hủy đơn",
    setupSteps: [
      "Gắn URL Adapter vào hệ thống OMS / Open Platform App / n8n nhận đơn Shopee.",
      "Gửi nguyên JSON đơn hàng Shopee (order_sn, recipient_address, item_list[].model_sku, tracking_number, shipping_label_url).",
      "Nếu SKU trên Shopee khác mã LyePet, chỉ cần khai báo ở Bảng Map SKU bên dưới.",
    ],
  },
];

export type NormalizedAdapterEvent =
  | {
      action: "CREATE_ORDER";
      order: {
        externalOrderCode: string;
        recipientName: string;
        recipientPhone: string;
        recipientAddress: string;
        blindShipping: boolean;
        carrierName: string;
        trackingCode: string;
        shippingLabelUrl: string;
        note: string;
        items: Array<{ sku: string; quantity: number; note: string }>;
      };
    }
  | {
      action: "CANCEL_ORDER";
      externalOrderCode: string;
      reason: string;
    }
  | {
      action: "IGNORE";
      reason: string;
    };

type AnyObj = Record<string, unknown>;

function asObj(v: unknown): AnyObj {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as AnyObj) : {};
}

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

function posInt(v: unknown): number {
  const n = typeof v === "number" ? v : parseInt(String(v ?? "0"), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(10_000, Math.floor(n)) : 0;
}

function parsePancake(body: AnyObj): NormalizedAdapterEvent {
  const d = asObj(body.data).id ? asObj(body.data) : body;
  const orderId = str(d.id || d.order_id || d.code);
  if (!orderId) return { action: "IGNORE", reason: "Thiếu mã đơn Pancake" };

  const externalOrderCode = `PC-${orderId}`;
  const statusNum = Number(d.status);
  const statusStr = str(d.status_name || d.status).toLowerCase();
  if (
    statusNum === 6 ||
    statusStr.includes("cancel") ||
    statusStr.includes("hủy")
  ) {
    return {
      action: "CANCEL_ORDER",
      externalOrderCode,
      reason: "Đơn hủy từ Pancake POS",
    };
  }

  const addr = asObj(d.shipping_address);
  const partner = asObj(d.partner);
  const rawItems = Array.isArray(d.items) ? d.items : [];
  const items = rawItems
    .map((raw) => {
      const it = asObj(raw);
      const vi = asObj(it.variation_info);
      const sku = str(
        vi.display_id ||
          vi.custom_id ||
          it.sku ||
          it.variation_id ||
          vi.barcode
      );
      const quantity = posInt(it.quantity);
      const note = str(it.note);
      return { sku, quantity, note };
    })
    .filter((i) => i.sku && i.quantity > 0);

  if (items.length === 0) {
    return { action: "IGNORE", reason: "Đơn Pancake không có mã SKU hợp lệ" };
  }

  return {
    action: "CREATE_ORDER",
    order: {
      externalOrderCode,
      recipientName: str(addr.full_name || d.bill_full_name) || "Khách Pancake",
      recipientPhone:
        str(addr.phone_number || d.bill_phone_number) || "0000000000",
      recipientAddress:
        str(addr.full_address || addr.address || d.shipping_address_text) ||
        "Địa chỉ trên tem vận đơn Pancake",
      blindShipping: true,
      carrierName: str(partner.partner_name || d.shipping_carrier || "Pancake"),
      trackingCode: str(partner.extend_code || d.tracking_number || d.tracking_code),
      shippingLabelUrl: str(d.shipping_label_url || partner.label_url),
      note: str(d.note || d.note_print),
      items,
    },
  };
}

function parseNhanh(body: AnyObj): NormalizedAdapterEvent {
  const event = str(body.event).toLowerCase();
  const d = asObj(body.data).id ? asObj(body.data) : body;
  const orderId = str(d.id || d.orderId);
  if (!orderId) {
    return { action: "IGNORE", reason: "Webhook ping hoặc thiếu ID đơn Nhanh.vn" };
  }

  const externalOrderCode = `NH-${orderId}`;
  const statusCode = str(d.statusCode || d.status).toLowerCase();
  if (
    statusCode.includes("cancel") ||
    statusCode.includes("abort") ||
    event.includes("delete")
  ) {
    return {
      action: "CANCEL_ORDER",
      externalOrderCode,
      reason: `Đơn hủy từ Nhanh.vn (${d.statusCode || event})`,
    };
  }

  // Nhanh.vn may send products as an array OR as an object keyed by productId
  const rawProducts = Array.isArray(d.products)
    ? d.products
    : Object.values(asObj(d.products));

  const items = rawProducts
    .map((raw) => {
      const p = asObj(raw);
      const sku = str(p.productCode || p.sku || p.code || p.productBarcode);
      const quantity = posInt(p.quantity);
      return { sku, quantity, note: str(p.description) };
    })
    .filter((i) => i.sku && i.quantity > 0);

  if (items.length === 0) {
    return { action: "IGNORE", reason: "Đơn Nhanh.vn không có mã SKU hợp lệ" };
  }

  return {
    action: "CREATE_ORDER",
    order: {
      externalOrderCode,
      recipientName: str(d.customerName) || "Khách Nhanh.vn",
      recipientPhone: str(d.customerMobile || d.customerPhone) || "0000000000",
      recipientAddress:
        [d.customerAddress, d.customerWardLocationName, d.customerDistrictName, d.customerCityName]
          .map(str)
          .filter(Boolean)
          .join(", ") || "Địa chỉ trên tem vận đơn Nhanh.vn",
      blindShipping: true,
      carrierName: str(d.carrierName || "Nhanh.vn"),
      trackingCode: str(d.carrierCode || d.trackingCode),
      shippingLabelUrl: str(d.shippingLabelUrl),
      note: str(d.description || d.privateDescription),
      items,
    },
  };
}

function parseShopify(body: AnyObj, headers: Headers): NormalizedAdapterEvent {
  const topic = (headers.get("x-shopify-topic") || "").toLowerCase();
  const orderId = str(body.name || body.order_number || body.id);
  if (!orderId) return { action: "IGNORE", reason: "Thiếu mã đơn Shopify" };

  const externalOrderCode = `SHP-${orderId.replace(/^#/, "")}`;

  if (topic.includes("cancel") || body.cancelled_at) {
    return {
      action: "CANCEL_ORDER",
      externalOrderCode,
      reason: str(body.cancel_reason) || "Đơn hủy từ Shopify",
    };
  }

  const ship = asObj(body.shipping_address);
  const bill = asObj(body.billing_address);
  const cust = asObj(body.customer);
  const fulfillments = Array.isArray(body.fulfillments) ? body.fulfillments : [];
  const firstFulfillment = asObj(fulfillments[0]);

  const rawItems = Array.isArray(body.line_items) ? body.line_items : [];
  const items = rawItems
    .map((raw) => {
      const it = asObj(raw);
      const sku = str(it.sku);
      const quantity = posInt(it.quantity);
      return { sku, quantity, note: str(it.variant_title) };
    })
    .filter((i) => i.sku && i.quantity > 0);

  if (items.length === 0) {
    return { action: "IGNORE", reason: "Đơn Shopify không có mã SKU hợp lệ" };
  }

  const recipientName =
    str(ship.name) ||
    `${str(ship.first_name)} ${str(ship.last_name)}`.trim() ||
    str(bill.name) ||
    `${str(cust.first_name)} ${str(cust.last_name)}`.trim() ||
    "Khách Shopify";

  const recipientPhone =
    str(ship.phone || body.phone || bill.phone || cust.phone) || "0000000000";

  const recipientAddress =
    [ship.address1, ship.address2, ship.city, ship.province, ship.country]
      .map(str)
      .filter(Boolean)
      .join(", ") || "Địa chỉ từ Shopify";

  return {
    action: "CREATE_ORDER",
    order: {
      externalOrderCode,
      recipientName,
      recipientPhone,
      recipientAddress,
      blindShipping: true,
      carrierName: str(firstFulfillment.tracking_company || "Shopify"),
      trackingCode: str(firstFulfillment.tracking_number),
      shippingLabelUrl: str(body.shipping_label_url),
      note: str(body.note),
      items,
    },
  };
}

function parseTikTok(body: AnyObj): NormalizedAdapterEvent {
  const d = asObj(body.data).order_id ? asObj(body.data) : body;
  const orderId = str(d.order_id || d.id);
  if (!orderId) return { action: "IGNORE", reason: "Thiếu order_id TikTok Shop" };

  const externalOrderCode = `TT-${orderId}`;
  const status = str(d.order_status || d.status).toUpperCase();
  if (status.includes("CANCEL")) {
    return {
      action: "CANCEL_ORDER",
      externalOrderCode,
      reason: str(d.cancel_reason) || "Đơn hủy từ TikTok Shop",
    };
  }

  const addr = asObj(d.recipient_address);
  const rawItems = Array.isArray(d.line_items)
    ? d.line_items
    : Array.isArray(d.item_list)
      ? d.item_list
      : [];

  const items = rawItems
    .map((raw) => {
      const it = asObj(raw);
      const sku = str(it.seller_sku || it.sku || it.sku_id);
      const quantity = posInt(it.quantity || it.sku_count || 1);
      return { sku, quantity, note: str(it.sku_name) };
    })
    .filter((i) => i.sku && i.quantity > 0);

  if (items.length === 0) {
    return { action: "IGNORE", reason: "Đơn TikTok Shop không có seller_sku hợp lệ" };
  }

  return {
    action: "CREATE_ORDER",
    order: {
      externalOrderCode,
      recipientName: str(addr.name || d.buyer_name) || "Khách TikTok Shop",
      recipientPhone: str(addr.phone_number || addr.phone) || "0000000000",
      recipientAddress:
        str(addr.full_address || addr.address_detail) ||
        "Địa chỉ trên tem vận đơn TikTok Shop",
      blindShipping: true,
      carrierName: str(d.shipping_provider || "TikTok Shop"),
      trackingCode: str(d.tracking_number),
      shippingLabelUrl: str(d.shipping_label_url || d.label_url),
      note: str(d.buyer_message || d.seller_note),
      items,
    },
  };
}

function parseShopee(body: AnyObj): NormalizedAdapterEvent {
  const d =
    asObj(body.data).order_sn || asObj(body.data).ordersn
      ? asObj(body.data)
      : body;
  const orderSn = str(d.order_sn || d.ordersn || d.id);
  if (!orderSn) return { action: "IGNORE", reason: "Thiếu order_sn Shopee" };

  const externalOrderCode = `SP-${orderSn}`;
  const status = str(d.order_status || d.status).toUpperCase();
  if (status.includes("CANCEL")) {
    return {
      action: "CANCEL_ORDER",
      externalOrderCode,
      reason: str(d.cancel_reason) || "Đơn hủy từ Shopee",
    };
  }

  const addr = asObj(d.recipient_address);
  const rawItems = Array.isArray(d.item_list)
    ? d.item_list
    : Array.isArray(d.items)
      ? d.items
      : [];

  const items = rawItems
    .map((raw) => {
      const it = asObj(raw);
      const sku = str(it.model_sku || it.item_sku || it.sku);
      const quantity = posInt(it.model_quantity_purchased || it.quantity || 1);
      return { sku, quantity, note: str(it.model_name) };
    })
    .filter((i) => i.sku && i.quantity > 0);

  if (items.length === 0) {
    return { action: "IGNORE", reason: "Đơn Shopee không có model_sku/item_sku hợp lệ" };
  }

  return {
    action: "CREATE_ORDER",
    order: {
      externalOrderCode,
      recipientName: str(addr.name || d.buyer_username) || "Khách Shopee",
      recipientPhone: str(addr.phone) || "0000000000",
      recipientAddress:
        str(addr.full_address) || "Địa chỉ trên tem vận đơn Shopee",
      blindShipping: true,
      carrierName: str(d.shipping_carrier || "Shopee"),
      trackingCode: str(d.tracking_number),
      shippingLabelUrl: str(d.shipping_label_url || d.label_url),
      note: str(d.message_to_seller || d.note),
      items,
    },
  };
}

export function normalizeAdapterPayload(
  platform: AdapterPlatform,
  rawBody: unknown,
  headers: Headers
): NormalizedAdapterEvent {
  const body = asObj(rawBody);
  switch (platform) {
    case "pancake":
      return parsePancake(body);
    case "nhanh":
      return parseNhanh(body);
    case "shopify":
      return parseShopify(body, headers);
    case "tiktok":
      return parseTikTok(body);
    case "shopee":
      return parseShopee(body);
  }
}
