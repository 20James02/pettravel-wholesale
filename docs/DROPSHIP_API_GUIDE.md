# Tài Liệu Hướng Dẫn Kết Nối Dropship API (v1) — LyePet WholeSale

> **Phiên bản:** `v1.0`  
> **Base URL (Production):** `https://wholesale.lyepet.com/api/v1/dropship`  
> **Định dạng dữ liệu:** JSON (`UTF-8`), thời gian chuẩn `ISO-8601 (UTC)`, tiền tệ `VND` (số nguyên).  
> **Hỗ trợ kỹ thuật & Đối soát công nợ:** Liên hệ trực tiếp Admin phụ trách nhánh qua Zalo.

---

## 1. Tổng Quan Quy Trình Kết Nối

Hệ thống **LyePet Dropship API** cho phép đối tác bán hàng (Shopee, TikTok Shop, Lazada, Website, Sapo, Haravan, ERP...) kết nối trực tiếp với kho LyePet:

1. **Đồng bộ danh mục (`GET /catalog`)**: Lấy toàn bộ thông tin sản phẩm, ảnh gốc, phân loại Màu × Size, mã `SKU` và **giá sỉ mặc định**.
2. **Đồng bộ tồn kho thời gian thực (`GET /inventory` + Webhook)**: Đọc tồn kho trực tiếp từ DB (không cache) và nhận đẩy sự kiện `inventory.out_of_stock` / `inventory.updated` tức thì khi kho thay đổi tồn.
3. **Đẩy đơn hàng (`POST /orders`)**: Tạo đơn từ 1 sản phẩm (miễn MOQ sỉ), trừ kho nguyên tử chống oversell, tự động ghi nhận công nợ và gắn cờ `blindShipping` (đóng gói ẩn thông tin kho).
4. **Gửi phiếu vận đơn sàn (`POST /orders/:code/shipping-label`)**: Gửi file PDF/ảnh tem vận đơn (Shopee/TikTok/SPX/GHN...) trực tiếp về màn hình in của kho.
5. **Theo dõi & Hủy đơn (`GET /orders/:code`, `POST /orders/:code/cancel`)**: Nhận Webhook `order.status_changed` mỗi khi kho xác nhận, đóng gói, bàn giao vận chuyển hoặc tự hủy đơn khi còn ở trạng thái `PENDING`.

---

## 2. Xác Thực, Phân Quyền & Giới Hạn Tốc Độ

### 2.1. Xác thực bằng API Key
Mọi request bắt buộc phải truyền API Key do Admin LyePet cấp qua một trong hai header:
- **Khuyến nghị:** `Authorization: Bearer lp_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`
- **Thay thế:** `X-API-Key: lp_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`

> **Lưu ý bảo mật:** API Key chỉ hiển thị **1 lần duy nhất** lúc khởi tạo. Tuyệt đối không đưa API Key lên mã nguồn Frontend (trình duyệt / app mobile); chỉ gọi API từ Backend server của đối tác. Hỗ trợ khóa theo **IP Whitelist** nếu đối tác có IP tĩnh.

### 2.2. Phân quyền (Scopes)
| Scope | Quyền hạn |
| :--- | :--- |
| `inventory:read` | Gọi `GET /inventory` và `POST /inventory/check` |
| `catalog:read` | Gọi `GET /catalog` |
| `orders:read` | Gọi `GET /orders` và `GET /orders/:code` |
| `orders:write` | Gọi `POST /orders`, `POST /orders/:code/shipping-label`, `POST /orders/:code/cancel` |
| `webhooks:manage` | Quản trị & kiểm tra Webhook |

### 2.3. Rate Limiting (Giới hạn tốc độ)
Mặc định **120 request / phút / đối tác** (có thể nâng theo nhu cầu). Mỗi phản hồi đều kèm các header:
- `X-RateLimit-Limit`: Hạn mức request/phút.
- `X-RateLimit-Remaining`: Số request còn lại trong cửa sổ hiện tại.
- `X-RateLimit-Reset`: Unix timestamp thời điểm reset hạn mức.
- Khi vượt ngưỡng, API trả về HTTP `429 RATE_LIMITED` kèm header `Retry-After: 60`.

---

## 3. Cấu Trúc Phản Hồi & Bảng Mã Lỗi

### Phản hồi thành công (`200` / `201`)
```json
{
  "ok": true,
  "data": { ... },
  "meta": {
    "serverTime": "2026-12-23T10:30:00.000Z",
    "requestId": "req_9d2f60042ab2"
  }
}
```

### Phản hồi lỗi (`4xx` / `5xx`)
```json
{
  "ok": false,
  "error": {
    "code": "OUT_OF_STOCK",
    "message": "SKU 'AO-C001-L' không đủ tồn kho (khả dụng: 0, yêu cầu: 2)",
    "details": { "sku": "AO-C001-L", "availableQty": 0, "requestedQty": 2 }
  },
  "meta": {
    "serverTime": "2026-12-23T10:30:00.000Z",
    "requestId": "req_a1b2c3d4e5f6"
  }
}
```

### Bảng mã lỗi chuẩn hóa
| HTTP | `error.code` | Ý nghĩa & Cách xử lý phía đối tác |
| :--- | :--- | :--- |
| `400` | `INVALID_PAYLOAD` / `INVALID_PARAM` | Dữ liệu gửi lên thiếu hoặc sai định dạng (xem `details`). |
| `400` | `SKU_NOT_FOUND` | Mã SKU không tồn tại hoặc sản phẩm đã ngừng kinh doanh. |
| `400` | `INVALID_LABEL_URL` | Link phiếu vận đơn không phải HTTPS công khai hợp lệ. |
| `400` | `MISSING_FILE` / `FILE_TOO_LARGE` / `INVALID_FILE_TYPE` | File vận đơn vượt quá 5MB hoặc không phải PDF/PNG/JPG/WebP hợp lệ. |
| `401` | `INVALID_API_KEY` / `KEY_EXPIRED` | Thiếu key, sai key, key đã bị thu hồi hoặc hết hạn. |
| `402` | `CREDIT_LIMIT_EXCEEDED` | Vượt hạn mức công nợ được cấp → Liên hệ Admin qua Zalo đối soát thanh toán. |
| `403` | `PARTNER_SUSPENDED` / `IP_NOT_ALLOWED` / `INSUFFICIENT_SCOPE` | Tài khoản bị tạm khóa, IP ngoài whitelist hoặc key thiếu scope. |
| `404` | `ORDER_NOT_FOUND` | Không tìm thấy đơn hàng thuộc đối tác này. |
| `409` | `OUT_OF_STOCK` | SKU hết hàng hoặc không đủ số lượng khả dụng tại thời điểm trừ kho. |
| `409` | `DUPLICATE_EXTERNAL_ORDER` | Mã `externalOrderCode` đã được tạo trước đó (xem `details.existingOrderCode`). |
| `409` | `IDEMPOTENCY_CONFLICT` | Dùng lại `Idempotency-Key` cũ nhưng nội dung body khác lần đầu. |
| `409` | `ORDER_NOT_CANCELLABLE` / `ORDER_CLOSED` | Đơn đã được kho xác nhận/đóng gói, không thể tự hủy qua API. |
| `429` | `RATE_LIMITED` | Vượt giới hạn request/phút → Chờ theo `Retry-After` rồi thử lại. |

---

## 4. Đặc Tả Chi Tiết Các API Endpoints

### 4.1. Lấy tồn kho thời gian thực
**`GET /inventory`** *(Scope: `inventory:read`)*

| Query Param | Kiểu | Mô tả |
| :--- | :--- | :--- |
| `skus` | string | Danh sách SKU cách nhau bởi dấu phẩy (tối đa **200 SKU**/lần). VD: `S01-DEN-M,AO-C001-L` |
| `updatedSince` | ISO-8601 | Chỉ lấy các SKU thuộc sản phẩm có cập nhật từ mốc thời gian này (tối ưu sync định kỳ). |
| `inStockOnly` | `1` | Chỉ trả về các SKU còn hàng (`availableQty > 0`). |
| `limit` | number | Số bản ghi/trang (mặc định `100`, tối đa `200`). |
| `cursor` | string | Con trỏ trang tiếp theo lấy từ `data.pagination.nextCursor`. |

**Response mẫu (`200 OK`):**
```json
{
  "ok": true,
  "data": {
    "items": [
      {
        "sku": "AO-C001-L",
        "productCode": "C001",
        "productName": "Áo thun thú cưng mùa hè",
        "variantName": "Size L - Xanh",
        "color": "Xanh",
        "size": "Size L",
        "availableQty": 42,
        "stockStatus": "IN_STOCK",
        "unitPrice": 35000,
        "tierPrices": [{ "minQty": 20, "price": 32000 }],
        "currency": "VND",
        "updatedAt": "2026-12-23T09:15:22.000Z"
      }
    ],
    "pagination": {
      "limit": 100,
      "hasMore": false,
      "nextCursor": null
    }
  }
}
```
> **Lưu ý:** `availableQty` đã tự động trừ tồn kho đệm (`safetyStockBuffer`) nếu Admin có thiết lập cho đối tác.

---

### 4.2. Kiểm tra tồn kho & báo giá giỏ hàng trước khi chốt đơn
**`POST /inventory/check`** *(Scope: `inventory:read`)*

**Request Body:**
```json
{
  "items": [
    { "sku": "AO-C001-L", "quantity": 2 },
    { "sku": "S01-DEN-M", "quantity": 1 }
  ]
}
```

**Response mẫu (`200 OK`):**
```json
{
  "ok": true,
  "data": {
    "allAvailable": true,
    "subtotal": 190000,
    "currency": "VND",
    "items": [
      {
        "sku": "AO-C001-L",
        "productCode": "C001",
        "productName": "Áo thun thú cưng mùa hè",
        "variantName": "Size L - Xanh",
        "found": true,
        "requestedQty": 2,
        "availableQty": 42,
        "sufficient": true,
        "unitPrice": 35000,
        "lineTotal": 70000,
        "reason": null
      }
    ]
  }
}
```

---

### 4.3. Đồng bộ danh mục sản phẩm đầy đủ
**`GET /catalog`** *(Scope: `catalog:read`)*

| Query Param | Kiểu | Mô tả |
| :--- | :--- | :--- |
| `category` | string | Lọc theo slug danh mục (VD: `ao-thu-cung`). |
| `search` | string | Tìm theo mã SP hoặc tên sản phẩm (hỗ trợ tiếng Việt không dấu). |
| `updatedSince` | ISO-8601 | Chỉ lấy sản phẩm có thay đổi từ mốc thời gian này. |
| `limit` | number | Số sản phẩm/trang (mặc định `50`, tối đa `100`). |
| `cursor` | string | Con trỏ trang tiếp theo (`data.pagination.nextCursor`). |

Trả về danh sách `products[]` gồm `code`, `name`, `slug`, `category`, `description`, `imageUrl`, `images[]`, `dimensions`, `tags[]`, và mảng `variants[]` (mỗi biến thể có `sku`, `variantName`, `color`, `size`, `imageUrl`, `unitPrice`, `tierPrices`, `availableQty`, `stockStatus`).

---

### 4.4. Ghi nhận đơn hàng Dropship
**`POST /orders`** *(Scope: `orders:write`)*

- **Header khuyến nghị bắt buộc:** `Idempotency-Key: <ma-duy-nhat-cho-don-nay>` (VD: dùng chính `externalOrderCode`). Nếu bị timeout mạng và gửi lại đúng `Idempotency-Key` + đúng payload trong vòng 7 ngày, hệ thống trả về đúng đơn đã tạo (kèm header `X-Idempotent-Replayed: true`), **không trừ kho lần 2 và không ghi công nợ 2 lần**.
- **Đơn giá:** Mặc định áp dụng **giá sỉ** (tự động tính giá bậc nếu đặt số lượng lớn), **không yêu cầu MOQ tối thiểu** (đặt từ 1 sản phẩm).

**Request Body:**
```json
{
  "externalOrderCode": "SP-261223ABCXYZ",
  "recipientName": "Nguyễn Văn A",
  "recipientPhone": "0901234567",
  "recipientAddress": "123 Nguyễn Trãi, Phường Bến Thành, Quận 1, TP.HCM",
  "blindShipping": true,
  "carrierName": "SPX Express",
  "trackingCode": "SPXVN0123456789",
  "shippingLabelUrl": "https://cdn.doitac.com/labels/SP-261223ABCXYZ.pdf",
  "note": "Gói kỹ chống sốc giúp shop",
  "items": [
    { "sku": "AO-C001-L", "quantity": 1, "note": "" }
  ]
}
```

| Trường | Bắt buộc | Mô tả |
| :--- | :---: | :--- |
| `externalOrderCode` | Có | Mã đơn trên hệ thống/sàn của đối tác (duy nhất trên từng đối tác, 2–80 ký tự). |
| `recipientName` | Có | Họ tên người nhận cuối. |
| `recipientPhone` | Có | SĐT người nhận cuối (8–30 ký tự). |
| `recipientAddress` | Có | Địa chỉ giao hàng đầy đủ. |
| `blindShipping` | Không | Mặc định `true`: Báo kho đóng gói ẩn thông tin/card/báo giá của LyePet. |
| `carrierName` | Không | Tên đơn vị vận chuyển (SPX, GHN, GHTK, J&T, Viettel Post...). |
| `trackingCode` | Không | Mã vận đơn của sàn / ĐVVC. |
| `shippingLabelUrl` | Không | Đường dẫn HTTPS công khai tới file tem vận đơn (hoặc upload file trực tiếp qua API mục 4.5). |
| `items` | Có | Mảng 1–100 dòng sản phẩm `{ sku, quantity, note? }`. |

**Response mẫu (`201 Created`):**
```json
{
  "ok": true,
  "data": {
    "orderCode": "PTW-20261223-8F3A1C",
    "externalOrderCode": "SP-261223ABCXYZ",
    "status": "PENDING",
    "subtotal": 35000,
    "totalAmount": 35000,
    "currency": "VND",
    "debtBalanceAfter": 1450000,
    "blindShipping": true,
    "carrierName": "SPX Express",
    "trackingCode": "SPXVN0123456789",
    "hasShippingLabel": true,
    "items": [
      {
        "sku": "AO-C001-L",
        "productName": "Áo thun thú cưng mùa hè",
        "variantName": "Size L - Xanh",
        "quantity": 1,
        "unitPrice": 35000,
        "lineTotal": 35000
      }
    ],
    "createdAt": "2026-12-23T10:35:00.000Z"
  }
}
```

---

### 4.5. Gửi file phiếu vận đơn sàn (PDF / Ảnh) về Admin
**`POST /orders/:code/shipping-label`** *(Scope: `orders:write`)*

Tham số `:code` chấp nhận **cả `orderCode` của LyePet lẫn `externalOrderCode` của đối tác**.

#### Cách 1: Upload trực tiếp file (Khuyến nghị — lưu bảo mật trên kho private R2)
- `Content-Type: multipart/form-data`
- Trường `file`: File **PDF, PNG, JPG hoặc WebP** hợp lệ (tối đa **5MB**, hệ thống kiểm tra magic-bytes).
- Trường tùy chọn: `trackingCode`, `carrierName`.

#### Cách 2: Gửi đường dẫn HTTPS qua JSON
- `Content-Type: application/json`
- Body: `{ "shippingLabelUrl": "https://...", "trackingCode": "SPXVN0123456789", "carrierName": "SPX Express" }`

Ngay khi tải lên thành công, nhân viên kho sẽ thấy nút **"Xem / In phiếu vận đơn sàn"** trên màn hình xử lý đơn hàng.

---

### 4.6. Danh sách & Tra cứu chi tiết đơn hàng
- **`GET /orders`** *(Scope: `orders:read`)*: Hỗ trợ `?status=PENDING&externalOrderCode=...&limit=50&cursor=...`.
- **`GET /orders/:code`** *(Scope: `orders:read`)*: Tra cứu bằng `orderCode` hoặc `externalOrderCode`, trả về trạng thái hiện tại, mã vận đơn, `hasShippingLabel`, danh sách sản phẩm và `timeline` lịch sử xử lý.

**Vòng đời trạng thái đơn (`status`):**
`PENDING` (Mới tạo) → `CONFIRMED` (Kho đã xác nhận) → `PACKING` (Đang đóng gói) → `SHIPPED` (Đã bàn giao vận chuyển) → `COMPLETED` (Hoàn tất) | `CANCELLED` (Đã hủy).

---

### 4.7. Hủy đơn hàng Dropship
**`POST /orders/:code/cancel`** *(Scope: `orders:write`)*

- Chỉ cho phép hủy khi đơn đang ở trạng thái **`PENDING`** (chưa được kho xác nhận đóng gói).
- Khi hủy thành công: tự động **hoàn tồn kho nguyên tử** và **trừ ngược công nợ** (`refundedDebt`).
- Nếu đơn đã chuyển sang `CONFIRMED` / `PACKING`, API trả `409 ORDER_NOT_CANCELLABLE` — vui lòng liên hệ Admin qua Zalo.

**Request Body:**
```json
{ "reason": "Khách hàng hủy đơn trên sàn Shopee" }
```

---

## 5. Webhook Real-time & Xác Thực Chữ Ký HMAC-SHA256

Để đồng bộ tồn kho và trạng thái đơn tức thì (giảm thiểu việc phải polling liên tục), đối tác cung cấp một **HTTPS Endpoint** cho Admin LyePet cấu hình.

### 5.1. Các sự kiện Webhook
| `event` | Thời điểm bắn | Dữ liệu chính (`data`) |
| :--- | :--- | :--- |
| `inventory.out_of_stock` | Kho bấm "Hết hàng" hoặc có SKU vừa về `0` | `{ items: [{ sku, productCode, availableQty: 0, stockStatus: "OUT_OF_STOCK", unitPrice }] }` |
| `inventory.updated` | Tồn kho thay đổi do có đơn mới / hủy đơn / nhập kho | `{ items: [{ sku, productCode, availableQty, stockStatus, unitPrice }] }` |
| `order.status_changed` | Kho chuyển trạng thái đơn Dropship | `{ orderCode, externalOrderCode, previousStatus, status, carrierName, trackingCode, totalAmount }` |
| `webhook.test` | Admin bấm nút "Test Ping" | `{ partnerCode, message }` |

### 5.2. Headers đi kèm mỗi Webhook
- `X-LyePet-Event`: Tên sự kiện (VD: `inventory.out_of_stock`).
- `X-LyePet-Timestamp`: Unix timestamp (giây) tại thời điểm gửi.
- `X-LyePet-Delivery-Id`: ID duy nhất của lần gửi (dùng để chống xử lý trùng).
- `X-LyePet-Signature`: `sha256=<hex>` — tính bằng `HMAC_SHA256(webhookSecret, timestamp + "." + rawBody)`.

> **Yêu cầu phía đối tác:** Phản hồi HTTP `2xx` trong vòng **6 giây**. Luôn xác thực `X-LyePet-Signature` và từ chối request nếu `|now - X-LyePet-Timestamp| > 300` giây để chống tấn công phát lại (replay attack).

### 5.3. Code mẫu xác thực Webhook

#### Node.js (Express / Next.js)
```ts
import crypto from "crypto";

export function verifyLyePetWebhook(
  rawBody: string,
  timestamp: string,
  signatureHeader: string,
  webhookSecret: string
): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - Number(timestamp)) > 300) return false;

  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

#### PHP
```php
<?php
function verifyLyePetWebhook(string $rawBody, string $timestamp, string $signatureHeader, string $secret): bool {
    if (abs(time() - (int)$timestamp) > 300) return false;
    $expected = 'sha256=' . hash_hmac('sha256', $timestamp . '.' . $rawBody, $secret);
    return hash_equals($expected, $signatureHeader);
}
```

#### Python (FastAPI / Flask)
```python
import hmac, hashlib, time

def verify_lyepet_webhook(raw_body: str, timestamp: str, signature_header: str, secret: str) -> bool:
    if abs(int(time.time()) - int(timestamp)) > 300:
        return False
    expected = "sha256=" + hmac.new(
        secret.encode("utf-8"),
        f"{timestamp}.{raw_body}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header or "")
```

---

## 6. Ví Dụ Tích Hợp Hoàn Chỉnh (Copy & Chạy Ngay)

### 6.1. cURL
```bash
# 1. Lấy tồn kho thời gian thực
curl -H "Authorization: Bearer lp_live_YOUR_KEY" \
  "https://wholesale.lyepet.com/api/v1/dropship/inventory?skus=AO-C001-L,S01-DEN-M"

# 2. Tạo đơn hàng Dropship (có Idempotency-Key chống trùng đơn)
curl -X POST "https://wholesale.lyepet.com/api/v1/dropship/orders" \
  -H "Authorization: Bearer lp_live_YOUR_KEY" \
  -H "Idempotency-Key: SP-261223ABCXYZ" \
  -H "Content-Type: application/json" \
  -d '{
    "externalOrderCode": "SP-261223ABCXYZ",
    "recipientName": "Nguyễn Văn A",
    "recipientPhone": "0901234567",
    "recipientAddress": "123 Nguyễn Trãi, Q.1, TP.HCM",
    "blindShipping": true,
    "carrierName": "SPX Express",
    "trackingCode": "SPXVN0123456789",
    "items": [{ "sku": "AO-C001-L", "quantity": 1 }]
  }'

# 3. Upload file PDF phiếu vận đơn sàn
curl -X POST "https://wholesale.lyepet.com/api/v1/dropship/orders/SP-261223ABCXYZ/shipping-label" \
  -H "Authorization: Bearer lp_live_YOUR_KEY" \
  -F "file=@label-SP-261223ABCXYZ.pdf" \
  -F "trackingCode=SPXVN0123456789" \
  -F "carrierName=SPX Express"
```

### 6.2. Node.js / TypeScript (Client Helper)
```ts
const BASE_URL = "https://wholesale.lyepet.com/api/v1/dropship";
const API_KEY = process.env.LYEPET_API_KEY!;

export async function getRealtimeStock(skus: string[]) {
  const res = await fetch(
    `${BASE_URL}/inventory?skus=${encodeURIComponent(skus.join(","))}`,
    { headers: { Authorization: `Bearer ${API_KEY}` } }
  );
  return res.json();
}

export async function createDropshipOrder(order: {
  externalOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  carrierName?: string;
  trackingCode?: string;
  items: Array<{ sku: string; quantity: number }>;
}) {
  const res = await fetch(`${BASE_URL}/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Idempotency-Key": order.externalOrderCode,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ blindShipping: true, ...order }),
  });
  return res.json();
}
```

### 6.3. Python (requests)
```python
import os, requests

BASE_URL = "https://wholesale.lyepet.com/api/v1/dropship"
HEADERS = {"Authorization": f"Bearer {os.environ['LYEPET_API_KEY']}"}

# Kiểm tra tồn kho trước khi tạo đơn
chk = requests.post(
    f"{BASE_URL}/inventory/check",
    headers=HEADERS,
    json={"items": [{"sku": "AO-C001-L", "quantity": 1}]},
    timeout=10,
).json()

# Upload file PDF vận đơn sàn cho đơn đã tạo
with open("label-SP-261223ABCXYZ.pdf", "rb") as f:
    up = requests.post(
        f"{BASE_URL}/orders/SP-261223ABCXYZ/shipping-label",
        headers=HEADERS,
        files={"file": ("label.pdf", f, "application/pdf")},
        data={"trackingCode": "SPXVN0123456789", "carrierName": "SPX Express"},
        timeout=15,
    ).json()
```

---

## 7. Checklist Go-Live Cho Đối Tác Dropship

- [ ] **Nhận thông tin từ Admin LyePet:** Mã đối tác (`DS-xxx`), `API Key` (`lp_live_...`), và `Webhook Secret` (`whsec_...`).
- [ ] **Đồng bộ SKU ban đầu:** Gọi `GET /catalog` (phân trang bằng `cursor`) để map đúng mã `SKU` LyePet vào sản phẩm trên sàn/web của đối tác.
- [ ] **Cấu hình đồng bộ tồn kho:** Đăng ký Webhook URL nhận `inventory.out_of_stock` / `inventory.updated`, kết hợp cronjob nhẹ 10–15 phút/lần gọi `GET /inventory?updatedSince=...` để đảm bảo không bao giờ lệch tồn.
- [ ] **Luôn truyền `Idempotency-Key`:** Gắn `Idempotency-Key` = `externalOrderCode` khi gọi `POST /orders` để an toàn khi mạng chập chờn cần retry.
- [ ] **Gửi kèm phiếu vận đơn sàn:** Gọi `POST /orders/:code/shipping-label` ngay khi sàn sinh mã vận đơn để kho in tem và đóng gói trong ngày.
- [ ] **Đối soát công nợ định kỳ:** Admin LyePet sẽ gửi bảng báo cáo công nợ qua Zalo để đối tác thanh toán ngoài và ghi sổ thanh toán.
