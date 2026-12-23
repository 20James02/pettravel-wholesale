export function buildDropshipGuideMarkdown(originBase: string): string {
  const baseUrl = `${originBase.replace(/\/+$/, "")}/api/v1/dropship`;
  return `# Tài Liệu Hướng Dẫn Kết Nối Dropship API (v1) — LyePet WholeSale

> **Phiên bản:** \`v1.0\`
> **Base URL (Production):** \`${baseUrl}\`
> **Định dạng:** JSON (UTF-8), thời gian chuẩn ISO-8601 (UTC), tiền tệ \`VND\` (số nguyên).
> **Hỗ trợ kỹ thuật & Đối soát công nợ:** Liên hệ trực tiếp Admin phụ trách nhánh qua Zalo.

---

## 1. Xác Thực, Phân Quyền & Rate Limit

- **Header xác thực:** \`Authorization: Bearer lp_live_xxxxxxxxxxxxxxxx\` (hoặc \`X-API-Key: lp_live_...\`).
- **Bảo mật:** API Key chỉ hiển thị 1 lần lúc cấp và được lưu dạng băm SHA-256. Tuyệt đối chỉ gọi từ Backend server, không nhúng vào Frontend/App.
- **Scopes:**
  - \`inventory:read\`: Đọc tồn kho thời gian thực & kiểm tra giỏ hàng
  - \`catalog:read\`: Đồng bộ danh mục sản phẩm
  - \`orders:read\`: Tra cứu danh sách & chi tiết đơn hàng
  - \`orders:write\`: Tạo đơn, gửi phiếu vận đơn sàn, hủy đơn
  - \`webhooks:manage\`: Quản trị & test Webhook
- **Rate Limit:** Mặc định \`120 req/phút/đối tác\` (trả kèm header \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\`, \`X-RateLimit-Reset\`). Khi vượt ngưỡng trả \`429 RATE_LIMITED\`.

---

## 2. Danh Sách Endpoints

| Method | Path | Scope | Chức năng |
| :--- | :--- | :--- | :--- |
| \`GET\` | \`/inventory\` | \`inventory:read\` | Lấy tồn kho & giá sỉ thời gian thực (\`?skus=...\`, \`?updatedSince=...\`, \`?inStockOnly=1\`, \`?cursor=&limit=100\`) |
| \`POST\` | \`/inventory/check\` | \`inventory:read\` | Kiểm tra tồn kho & báo giá hàng loạt cho giỏ hàng trước khi chốt đơn |
| \`GET\` | \`/catalog\` | \`catalog:read\` | Đồng bộ danh mục sản phẩm đầy đủ (ảnh R2, mô tả, biến thể, giá sỉ, tồn khả dụng) |
| \`POST\` | \`/orders\` | \`orders:write\` | Tạo đơn Dropship (bắt buộc \`Idempotency-Key\`, miễn MOQ, trừ kho nguyên tử, ghi công nợ) |
| \`GET\` | \`/orders\` | \`orders:read\` | Lấy danh sách đơn Dropship của đối tác (\`?status=&externalOrderCode=&limit=&cursor=\`) |
| \`GET\` | \`/orders/:code\` | \`orders:read\` | Tra cứu chi tiết đơn theo \`orderCode\` LyePet hoặc \`externalOrderCode\` của đối tác |
| \`POST\` | \`/orders/:code/shipping-label\` | \`orders:write\` | Gửi file phiếu vận đơn sàn PDF/PNG/JPG/WebP (<= 5MB, \`multipart/form-data\`) hoặc URL HTTPS |
| \`POST\` | \`/orders/:code/cancel\` | \`orders:write\` | Hủy đơn khi trạng thái còn \`PENDING\` (tự động hoàn kho & hoàn công nợ) |

---

## 3. Bảng Mã Lỗi Chuẩn Hóa

| HTTP | \`error.code\` | Ý nghĩa |
| :--- | :--- | :--- |
| \`400\` | \`INVALID_PAYLOAD\` / \`SKU_NOT_FOUND\` | Dữ liệu gửi lên thiếu/sai định dạng hoặc mã SKU không tồn tại |
| \`400\` | \`FILE_TOO_LARGE\` / \`INVALID_FILE_TYPE\` | File vận đơn vượt 5MB hoặc không phải PDF/PNG/JPG/WebP hợp lệ |
| \`401\` | \`INVALID_API_KEY\` / \`KEY_EXPIRED\` | API Key sai, đã bị thu hồi hoặc hết hạn |
| \`402\` | \`CREDIT_LIMIT_EXCEEDED\` | Vượt hạn mức công nợ → Liên hệ Admin Zalo đối soát thanh toán |
| \`403\` | \`PARTNER_SUSPENDED\` / \`IP_NOT_ALLOWED\` / \`INSUFFICIENT_SCOPE\` | Tài khoản tạm khóa, IP ngoài whitelist hoặc thiếu quyền scope |
| \`404\` | \`ORDER_NOT_FOUND\` | Không tìm thấy đơn hàng thuộc đối tác |
| \`409\` | \`OUT_OF_STOCK\` | SKU không đủ tồn kho khả dụng tại thời điểm trừ kho |
| \`409\` | \`DUPLICATE_EXTERNAL_ORDER\` / \`IDEMPOTENCY_CONFLICT\` | Trùng mã đơn đối tác hoặc dùng lại \`Idempotency-Key\` với payload khác |
| \`409\` | \`ORDER_NOT_CANCELLABLE\` | Đơn đã được kho xác nhận/đóng gói, không thể hủy qua API |
| \`429\` | \`RATE_LIMITED\` | Vượt giới hạn request/phút |

---

## 4. Webhook Real-time (HMAC-SHA256)

Sự kiện hệ thống tự động đẩy sang Webhook URL của đối tác:
- \`inventory.out_of_stock\`: Khi kho bấm Hết hàng hoặc SKU vừa về 0.
- \`inventory.updated\`: Khi tồn kho thay đổi (đơn mới / hủy đơn / nhập kho).
- \`order.status_changed\`: Khi kho chuyển trạng thái đơn (\`CONFIRMED\`, \`PACKING\`, \`SHIPPED\`, \`COMPLETED\`, \`CANCELLED\`).
- \`webhook.test\`: Sự kiện ping kiểm tra kết nối.

**Headers xác thực:**
- \`X-LyePet-Event\`, \`X-LyePet-Timestamp\`, \`X-LyePet-Delivery-Id\`
- \`X-LyePet-Signature\`: \`sha256=\` + \`HMAC_SHA256(webhookSecret, timestamp + "." + rawBody)\`
`;
}

export function buildDropshipOnboardingMarkdown(
  originBase: string,
  partner?: {
    code: string;
    name: string;
    zaloPhone: string;
    rateLimitPerMin: number;
    creditLimit: number;
    safetyStockBuffer: number;
    webhookSecret: string;
  }
): string {
  const baseUrl = `${originBase.replace(/\/+$/, "")}/api/v1/dropship`;
  const partnerBlock = partner
    ? `## Thông Tin Kết Nối Riêng Của Đối Tác
- **Tên đối tác:** ${partner.name}
- **Mã đối tác:** \`${partner.code}\`
- **Base URL:** \`${baseUrl}\`
- **Hạn mức tốc độ:** \`${partner.rateLimitPerMin} request/phút\`
- **Hạn mức công nợ:** ${partner.creditLimit > 0 ? `${partner.creditLimit.toLocaleString("vi-VN")} đ` : "Không giới hạn"}
- **Tồn kho đệm (buffer):** ${partner.safetyStockBuffer} sản phẩm
- **Webhook Secret:** \`${partner.webhookSecret || "(Chưa cấu hình)"}\`
- **API Key:** *(Admin gửi riêng 1 lần lúc khởi tạo)*
`
    : `## Thông Tin Kết Nối
- **Base URL:** \`${baseUrl}\`
- **API Key & Webhook Secret:** Do Admin phụ trách nhánh cấp riêng trong mục \`Dropship & API\`.
`;

  return `# Quy Trình Vận Hành & Checklist Go-Live Dropship — LyePet WholeSale

${partnerBlock}
---

## Quy Trình Vận Hành Chuẩn (Hàng Ngày)
1. **Đồng bộ danh mục & tồn kho:**
   - Lần đầu gọi \`GET /catalog\` (phân trang \`cursor\`) để map đúng mã \`SKU\` của kho LyePet.
   - Bật Webhook nhận \`inventory.out_of_stock\` & \`inventory.updated\` để tắt hàng trên Shopee/TikTok/Web trong 2 giây khi kho hết hàng.
   - Chạy cronjob đối chiếu nhẹ mỗi 15 phút bằng \`GET /inventory?updatedSince=...\`.
2. **Đẩy đơn hàng về kho:**
   - Gọi \`POST /orders\` với header \`Idempotency-Key: <externalOrderCode>\`.
   - Mặc định áp dụng **giá sỉ**, đặt từ 1 sản phẩm, \`blindShipping: true\` (kho đóng gói ẩn hoàn toàn thông tin kho).
   - Hệ thống tự động trừ tồn kho thực tế và ghi nhận công nợ cho đối tác.
3. **Gửi phiếu vận đơn sàn (Shopee / TikTok / Lazada):**
   - Ngay khi sàn sinh mã vận đơn, gọi \`POST /orders/:code/shipping-label\` upload file PDF/PNG tem vận đơn (tối đa 5MB).
   - Thủ kho LyePet in trực tiếp tem sàn dán lên gói hàng và bàn giao cho ĐVVC.
4. **Hủy đơn phát sinh:**
   - Khi đơn còn ở trạng thái \`PENDING\`, đối tác gọi \`POST /orders/:code/cancel\` để tự động hoàn tồn và hoàn công nợ.
   - Khi đơn đã chuyển sang \`CONFIRMED\` / \`PACKING\`, nhắn trực tiếp Admin qua Zalo để xử lý dừng đơn.
5. **Đối soát & Thanh toán công nợ qua Zalo:**
   - Định kỳ (theo tuần/tháng hoặc khi chạm hạn mức công nợ), Admin gửi bảng sao kê công nợ qua Zalo.
   - Đối tác chuyển khoản thanh toán ngoài; Admin xác nhận ghi sổ \`PAYMENT_RECEIVED\` để giảm dư nợ về 0 và mở lại hạn mức.

---

## Checklist Kiểm Thử Trước Khi Go-Live
- [ ] Xác thực thành công \`GET /inventory?limit=5\` (HTTP 200).
- [ ] Kiểm tra xử lý đúng khi gặp \`409 OUT_OF_STOCK\` và \`429 RATE_LIMITED\`.
- [ ] Gửi thử \`POST /orders\` kèm \`Idempotency-Key\`, thử gửi lại lần 2 để xác nhận trả \`X-Idempotent-Replayed: true\` (không đúp đơn).
- [ ] Gửi thử \`POST /orders/:code/shipping-label\` với file PDF/PNG và nhờ Admin kiểm tra nút **Xem / In phiếu vận đơn sàn**.
- [ ] Kiểm tra hủy đơn \`POST /orders/:code/cancel\` xác nhận tồn kho & công nợ tự hoàn lại.
- [ ] Kiểm tra chữ ký \`X-LyePet-Signature\` (HMAC-SHA256) khi Admin bấm **Test Ping** Webhook.
`;
}

export function buildDropshipPostmanCollection(originBase: string) {
  const baseUrl = `${originBase.replace(/\/+$/, "")}/api/v1/dropship`;
  return {
    info: {
      name: "LyePet WholeSale — Dropship API v1",
      description:
        "Bộ collection đầy đủ để kiểm thử & tích hợp Dropship API v1 (Tồn kho thời gian thực, Danh mục, Tạo/Tra cứu/Hủy đơn, Upload phiếu vận đơn sàn).",
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    auth: {
      type: "bearer",
      bearer: [{ key: "token", value: "{{api_key}}", type: "string" }],
    },
    variable: [
      { key: "base_url", value: baseUrl, type: "string" },
      { key: "api_key", value: "lp_live_REPLACE_WITH_YOUR_KEY", type: "string" },
      { key: "external_order_code", value: "SP-TEST-001", type: "string" },
      { key: "sample_sku", value: "AO-C001-L", type: "string" },
    ],
    item: [
      {
        name: "1. Lấy tồn kho thời gian thực (GET /inventory)",
        request: {
          method: "GET",
          header: [],
          url: {
            raw: "{{base_url}}/inventory?limit=50&inStockOnly=1",
            host: ["{{base_url}}"],
            path: ["inventory"],
            query: [
              { key: "limit", value: "50" },
              { key: "inStockOnly", value: "1" },
              { key: "skus", value: "{{sample_sku}}", disabled: true },
            ],
          },
        },
      },
      {
        name: "2. Kiểm tra giỏ hàng trước khi chốt (POST /inventory/check)",
        request: {
          method: "POST",
          header: [{ key: "Content-Type", value: "application/json" }],
          body: {
            mode: "raw",
            raw: JSON.stringify(
              { items: [{ sku: "{{sample_sku}}", quantity: 2 }] },
              null,
              2
            ),
          },
          url: {
            raw: "{{base_url}}/inventory/check",
            host: ["{{base_url}}"],
            path: ["inventory", "check"],
          },
        },
      },
      {
        name: "3. Đồng bộ danh mục sản phẩm (GET /catalog)",
        request: {
          method: "GET",
          header: [],
          url: {
            raw: "{{base_url}}/catalog?limit=20",
            host: ["{{base_url}}"],
            path: ["catalog"],
            query: [{ key: "limit", value: "20" }],
          },
        },
      },
      {
        name: "4. Tạo đơn Dropship (POST /orders)",
        request: {
          method: "POST",
          header: [
            { key: "Content-Type", value: "application/json" },
            { key: "Idempotency-Key", value: "{{external_order_code}}" },
          ],
          body: {
            mode: "raw",
            raw: JSON.stringify(
              {
                externalOrderCode: "{{external_order_code}}",
                recipientName: "Nguyễn Văn A",
                recipientPhone: "0901234567",
                recipientAddress: "123 Nguyễn Trãi, Q.1, TP.HCM",
                blindShipping: true,
                carrierName: "SPX Express",
                trackingCode: "SPXVN0123456789",
                note: "Gói kỹ chống sốc",
                items: [{ sku: "{{sample_sku}}", quantity: 1 }],
              },
              null,
              2
            ),
          },
          url: {
            raw: "{{base_url}}/orders",
            host: ["{{base_url}}"],
            path: ["orders"],
          },
        },
      },
      {
        name: "5. Upload file phiếu vận đơn PDF/Ảnh (POST /orders/:code/shipping-label)",
        request: {
          method: "POST",
          header: [],
          body: {
            mode: "formdata",
            formdata: [
              { key: "file", type: "file", src: "" },
              { key: "trackingCode", value: "SPXVN0123456789", type: "text" },
              { key: "carrierName", value: "SPX Express", type: "text" },
            ],
          },
          url: {
            raw: "{{base_url}}/orders/{{external_order_code}}/shipping-label",
            host: ["{{base_url}}"],
            path: ["orders", "{{external_order_code}}", "shipping-label"],
          },
        },
      },
      {
        name: "6. Danh sách đơn hàng (GET /orders)",
        request: {
          method: "GET",
          header: [],
          url: {
            raw: "{{base_url}}/orders?limit=20",
            host: ["{{base_url}}"],
            path: ["orders"],
            query: [{ key: "limit", value: "20" }],
          },
        },
      },
      {
        name: "7. Tra cứu chi tiết đơn (GET /orders/:code)",
        request: {
          method: "GET",
          header: [],
          url: {
            raw: "{{base_url}}/orders/{{external_order_code}}",
            host: ["{{base_url}}"],
            path: ["orders", "{{external_order_code}}"],
          },
        },
      },
      {
        name: "8. Hủy đơn PENDING (POST /orders/:code/cancel)",
        request: {
          method: "POST",
          header: [{ key: "Content-Type", value: "application/json" }],
          body: {
            mode: "raw",
            raw: JSON.stringify({ reason: "Khách hủy đơn trên sàn" }, null, 2),
          },
          url: {
            raw: "{{base_url}}/orders/{{external_order_code}}/cancel",
            host: ["{{base_url}}"],
            path: ["orders", "{{external_order_code}}", "cancel"],
          },
        },
      },
    ],
  };
}

export function buildDropshipOpenApiSpec(originBase: string) {
  const baseUrl = `${originBase.replace(/\/+$/, "")}/api/v1/dropship`;
  return {
    openapi: "3.1.0",
    info: {
      title: "LyePet WholeSale — Dropship Public API",
      version: "1.0.0",
      description:
        "API thời gian thực cho đối tác Dropship: đồng bộ danh mục, tra cứu tồn kho, kiểm tra giỏ hàng, ghi nhận/hủy đơn nguyên tử và tải lên phiếu vận đơn sàn.",
    },
    servers: [{ url: baseUrl, description: "Production Server" }],
    security: [{ BearerAuth: [] }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "API Key dạng lp_live_...",
        },
      },
    },
    paths: {
      "/inventory": {
        get: {
          summary: "Lấy tồn kho & giá sỉ thời gian thực",
          parameters: [
            { name: "skus", in: "query", schema: { type: "string" } },
            { name: "updatedSince", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "inStockOnly", in: "query", schema: { type: "string", enum: ["1"] } },
            { name: "limit", in: "query", schema: { type: "integer", default: 100, maximum: 200 } },
            { name: "cursor", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Danh sách tồn kho khả dụng" } },
        },
      },
      "/inventory/check": {
        post: {
          summary: "Kiểm tra tồn kho & tạm tính giá giỏ hàng",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items"],
                  properties: {
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["sku", "quantity"],
                        properties: {
                          sku: { type: "string" },
                          quantity: { type: "integer", minimum: 1 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Kết quả kiểm tra từng SKU" } },
        },
      },
      "/catalog": {
        get: {
          summary: "Đồng bộ danh mục sản phẩm đầy đủ",
          parameters: [
            { name: "category", in: "query", schema: { type: "string" } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "updatedSince", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 100 } },
            { name: "cursor", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Danh sách sản phẩm và biến thể" } },
        },
      },
      "/orders": {
        get: {
          summary: "Danh sách đơn Dropship của đối tác",
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "externalOrderCode", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
            { name: "cursor", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Danh sách đơn hàng" } },
        },
        post: {
          summary: "Tạo đơn hàng Dropship mới (trừ kho nguyên tử & ghi công nợ)",
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "externalOrderCode",
                    "recipientName",
                    "recipientPhone",
                    "recipientAddress",
                    "items",
                  ],
                  properties: {
                    externalOrderCode: { type: "string" },
                    recipientName: { type: "string" },
                    recipientPhone: { type: "string" },
                    recipientAddress: { type: "string" },
                    blindShipping: { type: "boolean", default: true },
                    carrierName: { type: "string" },
                    trackingCode: { type: "string" },
                    shippingLabelUrl: { type: "string", format: "uri" },
                    note: { type: "string" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["sku", "quantity"],
                        properties: {
                          sku: { type: "string" },
                          quantity: { type: "integer", minimum: 1 },
                          note: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Tạo đơn thành công" },
            "402": { description: "Vượt hạn mức công nợ" },
            "409": { description: "Hết tồn kho hoặc trùng mã đơn" },
          },
        },
      },
      "/orders/{code}": {
        get: {
          summary: "Tra cứu chi tiết đơn hàng theo orderCode hoặc externalOrderCode",
          parameters: [
            { name: "code", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Chi tiết đơn hàng và timeline" } },
        },
      },
      "/orders/{code}/shipping-label": {
        post: {
          summary: "Upload file phiếu vận đơn sàn (PDF/PNG/JPG/WebP <= 5MB) hoặc URL HTTPS",
          parameters: [
            { name: "code", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: { type: "string", format: "binary" },
                    trackingCode: { type: "string" },
                    carrierName: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Lưu phiếu vận đơn thành công" } },
        },
      },
      "/orders/{code}/cancel": {
        post: {
          summary: "Hủy đơn khi còn ở trạng thái PENDING (hoàn kho & hoàn công nợ)",
          parameters: [
            { name: "code", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { reason: { type: "string" } },
                },
              },
            },
          },
          responses: { "200": { description: "Hủy đơn thành công" } },
        },
      },
    },
  };
}
