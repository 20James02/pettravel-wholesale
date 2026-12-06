import type { Locale } from "./config";

export interface UiStrings {
  brandSubtitle: string;
  searchShort: string;
  wholesalePolicy: string;
  knowledgeHub: string;
  photosUnit: string;
  dimLabel: string;
  totalStockLabel: string;
  leftPrefix: string;
  typesUnit: string;
  inStockPrefix: string;
  outOfStockShort: string;
  register30s: string;
  guestBannerSub: string;
  // Product Detail & Matrix
  dealerPrice: string;
  inStock: string;
  outOfStock: string;
  dimensionsLabel: string;
  colorStep: string;
  sizeStep: string;
  variantStep: string;
  selectOneByOne: string;
  bulkMatrixTab: string;
  matrixTitle: string;
  presetFull1: string;
  presetSml2: string;
  presetAll2: string;
  clearQty: string;
  colorCol: string;
  fullRowCol: string;
  selectedLabel: string;
  variantsUnit: string;
  pcsUnit: string;
  estimatedTotal: string;
  addAllToCart: string;
  addedToCart: string;
  addToCart: string;
  qtyLabel: string;
  shareModel: string;
  copiedLink: string;
  descriptionTitle: string;
  promiseMix2m: string;
  promiseCargo: string;
  promiseEinvoice: string;
  guestPriceTitle: string;
  guestPriceDesc: string;
  loginToSeePrice: string;
  stampedPhotoNotice: string;
  guestMatrixNotice: string;
  loginNow: string;
  relatedProducts: string;
  viewMoreInCat: string;
  // Knowledge Hub & Policy
  home: string;
  hubEyebrow: string;
  hubTitle: string;
  hubSubtitle: string;
  minRead: string;
  readDetail: string;
  hubCtaTitle: string;
  hubCtaDesc: string;
  hubCtaBtn: string;
  otherGuides: string;
  faqTitle: string;
  policyHeroBadge: string;
  policyHeroTitle: string;
  policyHeroDesc: string;
  leadSubmitBtn: string;
  leadSubmittingBtn: string;
  // Cart & Footer
  freeshipUpsell: string;
  viewBestSellers: string;
  footerTagline: string;
  footerDesc: string;
  footerCategories: string;
  footerQuickLinks: string;
}

const VI: UiStrings = {
  brandSubtitle: "Tổng kho Phụ Kiện Thú Cưng",
  searchShort: "Tìm mã S01, tên SP...",
  wholesalePolicy: "Chính sách sỉ",
  knowledgeHub: "Cẩm nang",
  photosUnit: "ảnh",
  dimLabel: "KT",
  totalStockLabel: "Tổng kho",
  leftPrefix: "còn",
  typesUnit: "loại",
  inStockPrefix: "Còn",
  outOfStockShort: "Hết",
  register30s: "Đăng ký mở TK sỉ (30s)",
  guestBannerSub:
    "Đăng nhập bằng SĐT đại lý hoặc đăng ký mở tài khoản sỉ miễn phí trong 30 giây.",
  dealerPrice: "Giá sỉ đại lý",
  inStock: "Sẵn kho",
  outOfStock: "Tạm hết hàng",
  dimensionsLabel: "Kích thước",
  colorStep: "1. Màu sắc",
  sizeStep: "2. Kích cỡ / Phân loại",
  variantStep: "Phân loại",
  selectOneByOne: "Chọn từng mẫu",
  bulkMatrixTab: "Bảng nhập nhanh dây size",
  matrixTitle: "Bảng nhập nhanh theo dây",
  presetFull1: "+1 đủ dây",
  presetSml2: "+2 dây S–M–L",
  presetAll2: "+2 đủ dây",
  clearQty: "Xóa SL",
  colorCol: "Màu sắc",
  fullRowCol: "Cả dây",
  selectedLabel: "Đã chọn",
  variantsUnit: "phân loại",
  pcsUnit: "SP",
  estimatedTotal: "Tạm tính",
  addAllToCart: "Thêm tất cả vào giỏ sỉ",
  addedToCart: "Đã thêm vào giỏ sỉ!",
  addToCart: "Thêm vào giỏ sỉ",
  qtyLabel: "Số lượng",
  shareModel: "Chia sẻ mẫu",
  copiedLink: "Đã copy link",
  descriptionTitle: "Mô tả sản phẩm",
  promiseMix2m: "Nhập trộn mẫu từ 2 triệu",
  promiseCargo: "Đóng kiện gửi chành xe toàn quốc",
  promiseEinvoice: "Hỗ trợ xuất Hóa đơn điện tử",
  guestPriceTitle: "Giá sỉ tận kho chỉ hiển thị cho tài khoản Pet Shop đại lý",
  guestPriceDesc:
    "Nhằm bảo vệ giá bán lẻ cho hệ thống shop nhập sỉ, LyePet WholeSale ẩn giá sỉ công khai. Đăng nhập hoặc đăng ký mở tài khoản đại lý miễn phí trong 2 phút.",
  loginToSeePrice: "Đăng nhập xem giá sỉ",
  stampedPhotoNotice:
    "Đăng nhập tài khoản đại lý để xem ảnh chi tiết & bảng giá sỉ mẫu này",
  guestMatrixNotice:
    "Đăng nhập đại lý để nhập nhanh theo dây size & xem giá sỉ từng ô",
  loginNow: "Đăng nhập ngay",
  relatedProducts: "Sản phẩm sỉ cùng danh mục",
  viewMoreInCat: "Xem thêm trong danh mục",
  home: "Trang chủ",
  hubEyebrow: "KIẾN THỨC THỰC CHIẾN CHO CHỦ PET SHOP & SPA GROOMING",
  hubTitle: "Cẩm Nang Nhập Sỉ Phụ Kiện & Vận Hành Pet Shop",
  hubSubtitle:
    "Chia sẻ kinh nghiệm lên dây size quần áo chó mèo, cơ cấu nguồn hàng quay vòng vốn nhanh và tối ưu lợi nhuận bán lẻ từ hệ thống tổng kho LyePet WholeSale.",
  minRead: "phút đọc",
  readDetail: "Đọc chi tiết",
  hubCtaTitle: "Bạn đang tìm nguồn sỉ phụ kiện & quần áo thú cưng tận kho?",
  hubCtaDesc:
    "Đăng ký mở tài khoản đại lý trong 30 giây để xem bảng giá sỉ & tồn kho live 315+ mẫu sẵn kho.",
  hubCtaBtn: "Xem Chính sách sỉ & Đăng ký ngay",
  otherGuides: "Bài viết cẩm nang khác",
  faqTitle: "Câu hỏi thường gặp",
  policyHeroBadge: "TỔNG KHO SỈ PHỤ KIỆN & QUẦN ÁO THÚ CƯNG B2B",
  policyHeroTitle: "Chính Sách Nhập Sỉ & Đăng Ký Tài Khoản Đại Lý",
  policyHeroDesc:
    "Đơn sỉ tối thiểu từ 2.000.000₫ (nhập trộn mẫu tự do), tồn kho live 315+ mẫu sẵn kho, đóng kiện giao toàn quốc & hỗ trợ xuất khẩu ASEAN.",
  leadSubmitBtn: "Gửi đăng ký nhận bảng giá sỉ",
  leadSubmittingBtn: "Đang gửi đăng ký...",
  freeshipUpsell: "Ghép thêm mã chạy để tối ưu chi phí vận chuyển:",
  viewBestSellers: "Xem mã bán chạy →",
  footerTagline: "LyePet WholeSale — Tổng kho sỉ phụ kiện & quần áo thú cưng",
  footerDesc:
    "Chuyên sỉ tận kho quần áo chó mèo đủ dây XS–2XL, balo vận chuyển, chuồng nhà, ổ nệm, dây dắt & phụ kiện grooming cho Pet Shop và Spa toàn quốc.",
  footerCategories: "Danh mục sỉ nổi bật",
  footerQuickLinks: "Liên kết nhanh B2B",
};

const EN: UiStrings = {
  brandSubtitle: "Pet Accessories Wholesale Hub",
  searchShort: "Search SKU S01, product...",
  wholesalePolicy: "Wholesale Policy",
  knowledgeHub: "Pet Shop Guides",
  photosUnit: "photos",
  dimLabel: "Dim",
  totalStockLabel: "Total stock",
  leftPrefix: "left:",
  typesUnit: "variants",
  inStockPrefix: "Stock",
  outOfStockShort: "Out",
  register30s: "Register Wholesale (30s)",
  guestBannerSub:
    "Sign in with your dealer account or register free in 30 seconds to unlock factory wholesale prices.",
  dealerPrice: "Dealer Wholesale Price",
  inStock: "In Stock",
  outOfStock: "Out of Stock",
  dimensionsLabel: "Dimensions",
  colorStep: "1. Colors",
  sizeStep: "2. Sizes / Variants",
  variantStep: "Variant",
  selectOneByOne: "Select One by One",
  bulkMatrixTab: "Quick Bulk Size Matrix",
  matrixTitle: "Bulk Order Matrix",
  presetFull1: "+1 Full Run",
  presetSml2: "+2 S–M–L Run",
  presetAll2: "+2 Full Run",
  clearQty: "Clear Qty",
  colorCol: "Color",
  fullRowCol: "Full Row",
  selectedLabel: "Selected",
  variantsUnit: "variants",
  pcsUnit: "pcs",
  estimatedTotal: "Est. Total",
  addAllToCart: "Add All to Wholesale Cart",
  addedToCart: "Added to Wholesale Cart!",
  addToCart: "Add to Wholesale Cart",
  qtyLabel: "Quantity",
  shareModel: "Share Product",
  copiedLink: "Link Copied",
  descriptionTitle: "Product Description",
  promiseMix2m: "Mix SKUs from 2M VND",
  promiseCargo: "Nationwide & ASEAN Cargo Packing",
  promiseEinvoice: "VAT E-Invoice Available",
  guestPriceTitle: "Factory wholesale prices are exclusive to registered Pet Shops",
  guestPriceDesc:
    "To protect retail margins for our partner Pet Shops, wholesale prices are hidden publicly. Sign in or register your wholesale account free in 2 minutes.",
  loginToSeePrice: "Sign In to View Prices",
  stampedPhotoNotice:
    "Sign in with a dealer account to view detailed photos & wholesale pricing",
  guestMatrixNotice:
    "Sign in as a dealer to bulk-order by color × size matrix & view prices",
  loginNow: "Sign In Now",
  relatedProducts: "Related Wholesale Products",
  viewMoreInCat: "View more in category",
  home: "Home",
  hubEyebrow: "PRACTICAL INSIGHTS FOR PET SHOP & GROOMING SPA OWNERS",
  hubTitle: "Pet Shop Wholesale & Operations Handbook",
  hubSubtitle:
    "Practical guides on pet apparel size curves, fast-turning wholesale assortments, and retail margin optimization from LyePet WholeSale.",
  minRead: "min read",
  readDetail: "Read guide",
  hubCtaTitle: "Looking for direct factory wholesale pet accessories & apparel?",
  hubCtaDesc:
    "Register your wholesale account in 30 seconds to unlock live stock & factory pricing across 315+ ready-to-ship SKUs.",
  hubCtaBtn: "Wholesale Policy & Register",
  otherGuides: "More Pet Shop Guides",
  faqTitle: "Frequently Asked Questions",
  policyHeroBadge: "B2B PET ACCESSORIES & APPAREL WHOLESALE HUB",
  policyHeroTitle: "Wholesale Policy & Dealer Registration",
  policyHeroDesc:
    "Minimum wholesale order from 2,000,000 VND (free SKU mixing), 315+ ready-to-ship models with live inventory, and direct WhatsApp order support.",
  leadSubmitBtn: "Submit Wholesale Registration",
  leadSubmittingBtn: "Submitting...",
  freeshipUpsell: "Add fast-moving bestsellers to optimize shipping:",
  viewBestSellers: "View Best Sellers →",
  footerTagline: "LyePet WholeSale — Pet Accessories & Apparel Wholesale Hub",
  footerDesc:
    "Direct factory wholesale for dog & cat apparel (XS–2XL), pet carrier backpacks, beds, houses, leashes, bowls & grooming tools for Pet Shops and Spas.",
  footerCategories: "Top Wholesale Categories",
  footerQuickLinks: "B2B Quick Links",
};

const TH: UiStrings = {
  ...EN,
  brandSubtitle: "ศูนย์ค้าส่งอุปกรณ์สัตว์เลี้ยง",
  searchShort: "ค้นหารหัส S01, ชื่อสินค้า...",
  wholesalePolicy: "นโยบายราคาส่ง",
  knowledgeHub: "คู่มือ Pet Shop",
  photosUnit: "รูป",
  dimLabel: "ขนาด",
  totalStockLabel: "สต็อกรวม",
  leftPrefix: "เหลือ",
  typesUnit: "แบบ",
  inStockPrefix: "มี",
  outOfStockShort: "หมด",
  register30s: "สมัครตัวแทนส่ง (30 วิ)",
  guestBannerSub: "เข้าสู่ระบบตัวแทนหรือสมัครฟรีใน 30 วินาทีเพื่อดูราคาส่งจากคลัง",
  dealerPrice: "ราคาส่งตัวแทน",
  inStock: "พร้อมส่ง",
  outOfStock: "สินค้าหมดชั่วคราว",
  dimensionsLabel: "ขนาด",
  colorStep: "1. สี",
  sizeStep: "2. ไซส์ / ตัวเลือก",
  variantStep: "ตัวเลือก",
  selectOneByOne: "เลือกทีละแบบ",
  bulkMatrixTab: "ตารางสั่งยกชุด สี×ไซส์",
  matrixTitle: "ตารางสั่งซื้อแบบยกชุด",
  presetFull1: "+1 ครบไซส์",
  presetSml2: "+2 ไซส์ S–M–L",
  presetAll2: "+2 ครบไซส์",
  clearQty: "ล้างจำนวน",
  colorCol: "สี",
  fullRowCol: "ทั้งแถว",
  selectedLabel: "เลือกแล้ว",
  variantsUnit: "แบบ",
  pcsUnit: "ชิ้น",
  estimatedTotal: "ยอดรวมโดยประมาณ",
  addAllToCart: "เพิ่มทั้งหมดลงตะกร้าส่ง",
  addedToCart: "เพิ่มลงตะกร้าแล้ว!",
  addToCart: "เพิ่มลงตะกร้าส่ง",
  qtyLabel: "จำนวน",
  shareModel: "แชร์สินค้า",
  copiedLink: "คัดลอกลิงก์แล้ว",
  descriptionTitle: "รายละเอียดสินค้า",
  guestPriceTitle: "ราคาส่งจากคลังแสดงเฉพาะบัญชีร้าน Pet Shop ตัวแทน",
  loginToSeePrice: "เข้าสู่ระบบเพื่อดูราคาส่ง",
  home: "หน้าหลัก",
  hubTitle: "คู่มือเปิดร้าน Pet Shop และนำเข้าสินค้าส่ง",
  minRead: "นาทีในการอ่าน",
  readDetail: "อ่านเพิ่มเติม",
  otherGuides: "บทความอื่นๆ",
  faqTitle: "คำถามที่พบบ่อย",
  policyHeroTitle: "นโยบายขายส่งและสมัครบัญชีตัวแทน",
  leadSubmitBtn: "ส่งคำขอรับตารางราคาส่ง",
  viewBestSellers: "ดูสินค้าขายดี →",
};

const ID: UiStrings = {
  ...EN,
  brandSubtitle: "Pusat Grosir Aksesoris Hewan",
  searchShort: "Cari kode S01, produk...",
  wholesalePolicy: "Kebijakan Grosir",
  knowledgeHub: "Panduan Pet Shop",
  photosUnit: "foto",
  dimLabel: "Ukuran",
  totalStockLabel: "Total stok",
  leftPrefix: "sisa",
  typesUnit: "varian",
  inStockPrefix: "Stok",
  outOfStockShort: "Habis",
  register30s: "Daftar Grosir (30 dtk)",
  guestBannerSub: "Masuk dengan akun agen atau daftar gratis 30 detik untuk melihat harga grosir.",
  dealerPrice: "Harga Grosir Agen",
  inStock: "Tersedia",
  outOfStock: "Stok Habis",
  dimensionsLabel: "Dimensi",
  colorStep: "1. Warna",
  sizeStep: "2. Ukuran / Varian",
  variantStep: "Varian",
  selectOneByOne: "Pilih Satu per Satu",
  bulkMatrixTab: "Tabel Pesan Cepat Warna×Ukuran",
  matrixTitle: "Tabel Pesan Grosir",
  presetFull1: "+1 Semua Ukuran",
  presetSml2: "+2 Seri S–M–L",
  presetAll2: "+2 Semua Ukuran",
  clearQty: "Hapus Jml",
  colorCol: "Warna",
  fullRowCol: "1 Baris",
  selectedLabel: "Dipilih",
  variantsUnit: "varian",
  pcsUnit: "pcs",
  estimatedTotal: "Estimasi Total",
  addAllToCart: "Tambah Semua ke Keranjang",
  addedToCart: "Ditambahkan ke Keranjang!",
  addToCart: "Tambah ke Keranjang",
  qtyLabel: "Jumlah",
  shareModel: "Bagikan Produk",
  copiedLink: "Tautan Disalin",
  descriptionTitle: "Deskripsi Produk",
  guestPriceTitle: "Harga grosir pabrik khusus untuk akun agen Pet Shop",
  loginToSeePrice: "Masuk untuk Lihat Harga",
  home: "Beranda",
  hubTitle: "Panduan Grosir & Operasional Pet Shop",
  minRead: "menit baca",
  readDetail: "Baca selengkapnya",
  otherGuides: "Panduan Lainnya",
  faqTitle: "Pertanyaan Umum",
  policyHeroTitle: "Kebijakan Grosir & Pendaftaran Agen",
  leadSubmitBtn: "Kirim Pendaftaran Grosir",
  viewBestSellers: "Lihat Produk Terlaris →",
};

const MS: UiStrings = {
  ...EN,
  brandSubtitle: "Hab Borong Aksesori Haiwan",
  searchShort: "Cari kod S01, produk...",
  wholesalePolicy: "Polisi Borong",
  knowledgeHub: "Panduan Pet Shop",
  photosUnit: "foto",
  dimLabel: "Saiz",
  totalStockLabel: "Jumlah stok",
  leftPrefix: "baki",
  typesUnit: "jenis",
  inStockPrefix: "Stok",
  outOfStockShort: "Habis",
  register30s: "Daftar Borong (30 saat)",
  guestBannerSub: "Log masuk akaun ejen atau daftar percuma 30 saat untuk melihat harga borong.",
  dealerPrice: "Harga Borong Ejen",
  inStock: "Ada Stok",
  outOfStock: "Habis Stok",
  dimensionsLabel: "Dimensi",
  colorStep: "1. Warna",
  sizeStep: "2. Saiz / Varian",
  variantStep: "Varian",
  selectOneByOne: "Pilih Satu-Satu",
  bulkMatrixTab: "Jadual Pesanan Pukal Warna×Saiz",
  matrixTitle: "Jadual Pesanan Pukal",
  presetFull1: "+1 Set Penuh",
  presetSml2: "+2 Set S–M–L",
  presetAll2: "+2 Set Penuh",
  clearQty: "Kosongkan",
  colorCol: "Warna",
  fullRowCol: "1 Baris",
  selectedLabel: "Dipilih",
  variantsUnit: "varian",
  pcsUnit: "unit",
  estimatedTotal: "Anggaran Jumlah",
  addAllToCart: "Tambah Semua ke Troli",
  addedToCart: "Ditambah ke Troli!",
  addToCart: "Tambah ke Troli",
  qtyLabel: "Kuantiti",
  shareModel: "Kongsi Produk",
  copiedLink: "Pautan Disalin",
  descriptionTitle: "Penerangan Produk",
  guestPriceTitle: "Harga borong kilang eksklusif untuk akaun ejen Pet Shop",
  loginToSeePrice: "Log Masuk Lihat Harga",
  home: "Utama",
  hubTitle: "Panduan Borong & Operasi Pet Shop",
  minRead: "minit bacaan",
  readDetail: "Baca lanjut",
  otherGuides: "Panduan Lain",
  faqTitle: "Soalan Lazim",
  policyHeroTitle: "Polisi Borong & Pendaftaran Ejen",
  leadSubmitBtn: "Hantar Pendaftaran Borong",
  viewBestSellers: "Lihat Produk Terlaris →",
};

const KM: UiStrings = {
  ...EN,
  brandSubtitle: "ឃ្លាំងលក់ដុំសម្ភារៈសត្វចិញ្ចឹម",
  searchShort: "ស្វែងរកកូដ S01, ឈ្មោះទំនិញ...",
  wholesalePolicy: "គោលការណ៍លក់ដុំ",
  knowledgeHub: "មគ្គុទ្ទេសក៍ Pet Shop",
  photosUnit: "រូបភាព",
  dimLabel: "ទំហំ",
  totalStockLabel: "ស្តុកសរុប",
  leftPrefix: "សល់",
  typesUnit: "ប្រភេទ",
  inStockPrefix: "មាន",
  outOfStockShort: "អស់",
  register30s: "ចុះឈ្មោះលក់ដុំ (30 វិនាទី)",
  dealerPrice: "តម្លៃដុំតំណាងចែកចាយ",
  inStock: "មានក្នុងស្តុក",
  outOfStock: "អស់ស្តុក",
  dimensionsLabel: "ទំហំ",
  colorStep: "1. ពណ៌",
  sizeStep: "2. ទំហំ / ប្រភេទ",
  variantStep: "ប្រភេទ",
  selectOneByOne: "ជ្រើសរើសម្តងមួយ",
  bulkMatrixTab: "តារាងបញ្ជាទិញរហ័ស ពណ៌×ទំហំ",
  matrixTitle: "តារាងបញ្ជាទិញដុំ",
  addAllToCart: "បន្ថែមទាំងអស់ទៅកន្ត្រក",
  addedToCart: "បានបន្ថែមទៅកន្ត្រក!",
  addToCart: "បន្ថែមទៅកន្ត្រកដុំ",
  qtyLabel: "ចំនួន",
  descriptionTitle: "ព័ត៌មានលម្អិតផលិតផល",
  home: "ទំព័រដើម",
  hubTitle: "មគ្គុទ្ទេសក៍ Pet Shop និងការនាំចូលដុំ",
  readDetail: "អានលម្អិត",
  policyHeroTitle: "គោលការណ៍លក់ដុំ និងចុះឈ្មោះតំណាង",
  leadSubmitBtn: "ផ្ញើសំណើចុះឈ្មោះលក់ដុំ",
};

const LO: UiStrings = {
  ...EN,
  brandSubtitle: "ສູນຂາຍສົ່ງອຸປະກອນສັດລ້ຽງ",
  searchShort: "ຄົ້ນຫາລະຫັດ S01, ສິນຄ້າ...",
  wholesalePolicy: "ນະໂຍບາຍຂາຍສົ່ງ",
  knowledgeHub: "ຄູ່ມື Pet Shop",
  photosUnit: "ຮູບ",
  dimLabel: "ຂະໜາດ",
  totalStockLabel: "ສ្តុកລວມ",
  leftPrefix: "ເຫຼືອ",
  typesUnit: "ແບບ",
  inStockPrefix: "ມີ",
  outOfStockShort: "ໝົດ",
  register30s: "ສະໝັກຕົວແທນສົ່ງ (30 ວິ)",
  dealerPrice: "ລາຄາສົ່ງຕົວແທນ",
  inStock: "ພ້ອມສົ່ງ",
  outOfStock: "ສິນຄ້າໝົດ",
  dimensionsLabel: "ຂະໜາດ",
  colorStep: "1. ສີ",
  sizeStep: "2. ໄຊສ໌ / ຕົວເລືອກ",
  variantStep: "ຕົວເລືອກ",
  selectOneByOne: "ເລືອກເທື່ອລະແບບ",
  bulkMatrixTab: "ຕາຕະລາງສັ່ງຍົກຊຸດ ສີ×ໄຊສ໌",
  matrixTitle: "ຕາຕະລາງສັ່ງຊື້ແບບຍົກຊຸດ",
  addAllToCart: "ເພີ່ມທັງໝົດລົງກະຕ່າ",
  addedToCart: "ເພີ່ມລົງກະຕ່າແລ້ວ!",
  addToCart: "ເພີ່ມລົງກະຕ່າສົ່ງ",
  qtyLabel: "ຈຳນວນ",
  descriptionTitle: "ລາຍລະອຽດສິນຄ້າ",
  home: "ໜ້າຫຼັກ",
  hubTitle: "ຄູ່ມືເປີດຮ້ານ Pet Shop ແລະ ຂາຍສົ່ງ",
  readDetail: "ອ່ານເພີ່ມເຕີມ",
  policyHeroTitle: "ນະໂຍບາຍຂາຍສົ່ງ ແລະ ສະໝັກຕົວແທນ",
  leadSubmitBtn: "ສົ່ງຄຳຂໍສະໝັກຂາຍສົ່ງ",
};

export const UI_STRINGS: Record<Locale, UiStrings> = {
  vi: VI,
  en: EN,
  th: TH,
  id: ID,
  ms: MS,
  km: KM,
  lo: LO,
};

export function getUiStrings(locale: Locale): UiStrings {
  return UI_STRINGS[locale] || VI;
}
