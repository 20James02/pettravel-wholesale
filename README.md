# Pet Travel Wholesale (B2B)

Nền tảng web bán sỉ đồ thú cưng tối ưu cho 3 trải nghiệm cốt lõi:
1. **Hiển thị sản phẩm sỉ mật độ cao:** Chuyển đổi nhanh giữa **Bảng sỉ (Table View)** & **Lưới (Grid View)**, **Quick View Drawer + Ma trận biến thể**, ẩn giá sỉ với khách chưa đăng nhập.
2. **Tìm kiếm & Lọc siêu tốc:** Omni-Search (`Ctrl+K` / `/`) hỗ trợ tiếng Việt không dấu, tìm chính xác mã SKU / barcode, Quick-Add ngay trong dropdown, bộ lọc đa chiều đồng bộ URL.
3. **Đặt hàng nhanh:** Nhập số lượng trực tiếp trên bảng giá, **Quick Order Pad** dán hàng loạt từ Excel/Zalo/CSV, **Giỏ hàng sỉ Sticky Drawer** tự tính bậc giá & tiến độ freeship, **Checkout 1 bước**, và **Đặt lại đơn cũ 1-Click**.

## Chạy local

```powershell
npm.cmd install
npm.cmd run db:setup
npm.cmd run dev
```

Mở `http://localhost:3000`.

### Tài khoản dùng thử (đã seed sẵn)
- **Đại lý:** `daily@petshop.vn` / `123456`
- **Quản trị Admin:** `admin@pettravel.vn` / `admin123`
