export interface PetShopGuide {
  slug: string;
  title: string;
  description: string;
  tag: string;
  readMinutes: number;
  publishedAt: string;
  relatedCategorySlug?: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }>;
  faqs: Array<{ q: string; a: string }>;
}

export const PETSHOP_GUIDES: PetShopGuide[] = [
  {
    slug: "bang-size-quan-ao-cho-meo-chuan-cho-pet-shop",
    title: "Bảng Size Quần Áo Chó Mèo Chuẩn XS–2XL & Cách Lên Dây Size Không Tồn Kho",
    description:
      "Hướng dẫn đo vòng ngực, dài lưng chuẩn cho Poodle, Phốc Sóc, Corgi, Mèo Anh lông ngắn và tỷ lệ nhập dây size quần áo thú cưng giúp Pet Shop quay vòng vốn nhanh.",
    tag: "Kinh nghiệm nhập sỉ Áo",
    readMinutes: 5,
    publishedAt: "2026-12-06",
    relatedCategorySlug: "ao",
    sections: [
      {
        heading: "1. Bảng quy đổi size quần áo chó mèo phổ biến tại Pet Shop",
        paragraphs: [
          "Khi tư vấn cho khách lẻ tại Pet Shop hoặc bán online, chỉ hỏi cân nặng rất dễ bị đổi trả vì cùng 4kg nhưng Poodle chân cao lưng ngắn sẽ mặc khác hoàn toàn với Corgi hay Lạp Xưởng. Chủ shop nên chốt theo 2 thông số chính: vòng ngực (đo sát sau 2 chân trước, cộng thêm 2–3cm cử động) và chiều dài lưng (từ gáy đến gốc đuôi).",
        ],
        bullets: [
          "Size XS (Ngực 28–30cm · Lưng 18–20cm · ~1–1.8kg): Chó con, Chihuahua, Phốc Sóc mini, mèo con.",
          "Size S (Ngực 32–35cm · Lưng 23–25cm · ~2–3kg): Poodle Tiny/Toy, Phốc Sóc trưởng thành, mèo ta nhỏ.",
          "Size M (Ngực 38–42cm · Lưng 28–30cm · ~3.5–5kg): Poodle chuẩn, Mèo Anh lông ngắn (ALN), Bichon — nhóm size bán chạy nhất.",
          "Size L (Ngực 44–48cm · Lưng 33–35cm · ~5.5–7.5kg): Mèo ALN đực lớn, Pug nhỏ, Poodle lớn.",
          "Size XL (Ngực 50–54cm · Lưng 38–40cm · ~8–11kg): Corgi, Pug trưởng thành, Bull Pháp.",
          "Size 2XL (Ngực 56–62cm · Lưng 42–45cm · ~12–16kg): Bull Pháp lớn, Shiba, Corgi béo.",
        ],
      },
      {
        heading: "2. Tỷ lệ lên dây size tối ưu vốn cho Pet Shop & Spa Grooming",
        paragraphs: [
          "Sai lầm phổ biến nhất của shop mới nhập sỉ là chia đều số lượng từ XS đến 2XL (mỗi size lấy 2 cái), dẫn đến tồn đọng XS và 2XL trong khi S–M–L hết hàng ngay tuần đầu tiên.",
          "Tại các Pet Shop khu vực đô thị, tỷ lệ bán thực tế thường tập trung 70% ở nhóm S – M – L. Nếu nhập 10 áo cho một mã mẫu mới, tỷ lệ tối ưu là: 1 XS – 2 S – 3 M – 2 L – 1 XL – 1 2XL (hoặc bỏ XS nếu tệp khách của shop chủ yếu nuôi mèo ALN & Corgi).",
        ],
      },
      {
        heading: "3. Lợi thế nhập trộn màu trộn size tại LyePet WholeSale",
        paragraphs: [
          "Với hơn 118+ mẫu áo sẵn kho từ thun lạnh, cotton thoáng mát đến áo khoác mùa lạnh, LyePet WholeSale cho phép đại lý chọn lẻ từng màu và từng size trên bảng đặt hàng mà không bắt buộc ôm nguyên dây. Nhờ vậy shop dễ dàng test mẫu mới và dồn ngân sách vào đúng nhóm size quay vòng nhanh nhất.",
        ],
      },
    ],
    faqs: [
      {
        q: "Nhập sỉ quần áo thú cưng tại LyePet WholeSale có cần lấy đủ 6 size XS–2XL không?",
        a: "Không bắt buộc. Chủ shop được chọn linh hoạt từng màu và từng size theo tệp khách thực tế của cửa hàng, chỉ cần tổng đơn từ 2.000.000₫ (được trộn cùng balo, dây dắt và phụ kiện khác).",
      },
      {
        q: "Mèo Anh lông ngắn 4.5kg nên tư vấn mặc size nào?",
        a: "Mèo ALN 4.5kg thường có vòng ngực 39–42cm, mặc vừa đẹp size M (với áo thun co giãn) hoặc nhảy lên size L nếu là áo khoác dày/không co giãn.",
      },
    ],
  },
  {
    slug: "nguon-si-balo-van-chuyen-thu-cung-tan-kho",
    title: "Kinh Nghiệm Chọn Nguồn Sỉ Balo & Túi Vận Chuyển Thú Cưng Biên Lợi Nhuận Cao",
    description:
      "Phân biệt các dòng balo phi hành gia, balo lưới 5 mặt, túi đeo chéo dễ bán nhất tại Pet Shop và lưu ý kiểm tra form, khóa kéo, đóng kiện gửi chành xe.",
    tag: "Nguồn sỉ Balo & Túi",
    readMinutes: 4,
    publishedAt: "2026-12-06",
    relatedCategorySlug: "balo-van-chuyen",
    sections: [
      {
        heading: "1. 3 dòng balo vận chuyển chủ lực mọi Pet Shop nên trưng bày",
        paragraphs: [
          "Balo và túi vận chuyển là nhóm hàng có giá trị đơn cao (upsell cực tốt khi khách đưa thú cưng đi tiêm phòng, đi Spa Grooming hoặc về quê dịp lễ). Shop không cần nhập dàn trải quá nhiều mẫu trùng công năng, chỉ cần phủ đủ 3 phân khúc:",
        ],
        bullets: [
          "Balo lưới thoáng khí 5 mặt / vải rèm che: Dễ bán nhất cho chủ mèo nhát (có rèm che giảm stress), nhẹ, gấp gọn được khi không dùng.",
          "Balo phi hành gia / mặt trong suốt: Bắt mắt khi trưng bày trên kệ, cực thu hút khách trẻ nuôi mèo con hoặc chó nhỏ dưới 6kg.",
          "Túi xách tay / túi đeo chéo gấp gọn: Giá dễ tiếp cận, thích hợp làm sản phẩm bán kèm khi khách mua thức ăn hoặc cát vệ sinh.",
        ],
      },
      {
        heading: "2. Lưu ý đóng kiện & gửi chành xe để tiết kiệm cước vận chuyển",
        paragraphs: [
          "Với hàng cồng kềnh như balo vận chuyển, chi phí vận chuyển ảnh hưởng trực tiếp tới biên lợi nhuận của shop ở tỉnh. Tại LyePet WholeSale, kho hỗ trợ xếp lồng gọn các mẫu balo gấp gọn và gửi trực tiếp ra chành xe quen (Phương Trang, Tô Châu, nhà xe liên tỉnh) giúp giảm 40–60% cước so với chuyển phát nhanh thông thường.",
        ],
      },
    ],
    faqs: [
      {
        q: "Balo vận chuyển có sẵn nhiều màu để shop nhập trộn không?",
        a: "Có. Mỗi mã balo đều hiển thị tồn kho live theo từng màu sắc (hồng, xanh dương, xám, be...) để shop nhập trộn mỗi màu 1–2 chiếc trưng kệ cho đa dạng.",
      },
    ],
  },
  {
    slug: "mo-pet-shop-can-nhap-nhung-nhom-hang-nao",
    title: "Mở Pet Shop Cần Nhập Những Nhóm Phụ Kiện Nào Để Quay Vòng Vốn Nhanh?",
    description:
      "Cơ cấu nhập hàng 60–30–10 thực chiến cho người mới mở Pet Shop hoặc Spa Grooming: tối ưu ngân sách phụ kiện, tránh tồn kho chết và tăng giá trị hóa đơn.",
    tag: "Mở Pet Shop",
    readMinutes: 5,
    publishedAt: "2026-12-06",
    sections: [
      {
        heading: "1. Công thức cơ cấu phụ kiện 60 – 30 – 10 cho Pet Shop mới",
        paragraphs: [
          "Nhiều chủ shop mới mở thường chi quá nhiều ngân sách vào đồ trang trí đẹp mắt nhưng ít người mua lặp lại, trong khi lại thiếu những món thiết yếu khách hỏi mỗi ngày. Công thức an toàn đã được nhiều đại lý LyePet WholeSale áp dụng thành công là 60 – 30 – 10:",
        ],
        bullets: [
          "60% Hàng thiết yếu quay vòng nhanh: Dây dắt kèm yếm chống tuột, vòng cổ, bát ăn, lược chải lông, bình nước di động — nhu cầu mua quanh năm.",
          "30% Hàng biên lợi nhuận cao (Upsell): Quần áo thú cưng theo mùa (tập trung size S–M–L), balo/túi vận chuyển — bán cực mạnh ngay sau khi khách làm dịch vụ tắm cắt tỉa tại Spa.",
          "10% Hàng điểm nhấn hút mắt (Hero items): Một vài mẫu balo trong suốt, áo thiết kế nổi bật trưng bày ở tủ kính mặt tiền để kéo khách vãng lai bước vào shop.",
        ],
      },
      {
        heading: "2. Bắt đầu từ đơn sỉ gọn nhẹ 2–5 triệu rồi nhập bổ sung theo dữ liệu bán",
        paragraphs: [
          "Thay vì ôm lô 30–50 triệu ngay đợt đầu, hãy nhập trộn đa dạng mã với số lượng 2–3 cái/màu để đo sức mua thực tế của khu vực trong 2 tuần đầu. Với kho sẵn hàng cập nhật live như LyePet WholeSale, mã nào bán chạy shop chỉ cần bấm nút 'Đặt lại' để châm hàng trong 1 phút.",
        ],
      },
    ],
    faqs: [
      {
        q: "Chuẩn bị mở Pet Shop chưa có giấy phép kinh doanh có đăng ký tài khoản sỉ được không?",
        a: "Hoàn toàn được. Bạn chỉ cần để lại thông tin ở trang Chính sách sỉ hoặc nhắn Zalo Admin để mở tài khoản đại lý xem giá sỉ và được tư vấn cơ cấu hàng khai trương.",
      },
    ],
  },
  {
    slug: "cach-tinh-gia-ban-le-va-quan-ly-ton-kho-phu-kien-thu-cung",
    title: "Cách Định Giá Bán Lẻ & Quản Lý Tồn Kho Phụ Kiện Thú Cưng Cho Chủ Pet Shop",
    description:
      "Khung biên lợi nhuận thực tế cho từng nhóm phụ kiện thú cưng (áo, balo, dây dắt) và cách kết hợp combo tại quầy thu ngân giúp tăng 30% doanh thu.",
    tag: "Vận hành Pet Shop",
    readMinutes: 4,
    publishedAt: "2026-12-06",
    sections: [
      {
        heading: "1. Biên lợi nhuận chuẩn theo từng nhóm phụ kiện thú cưng",
        paragraphs: [
          "Khác với thức ăn/cát vệ sinh (biên lãi mỏng 10–18% dùng để kéo khách quay lại), phụ kiện và quần áo thú cưng chính là nguồn tạo lợi nhuận ròng chính cho Pet Shop:",
        ],
        bullets: [
          "Quần áo thú cưng: Biên lãi bán lẻ phổ biến 45%–70% (dễ bán combo 'Mua 2 áo tặng vòng cổ' hoặc giảm 10% khi làm combo tắm Spa).",
          "Balo & Túi vận chuyển: Biên lãi 35%–55%, giá trị đơn cao nên chỉ cần bán 1–2 chiếc/ngày đã gánh tốt chi phí mặt bằng.",
          "Dây dắt, vòng cổ, phụ kiện nhỏ: Biên lãi 50%–80%, đặt ngay kệ gần quầy thanh toán để khách tiện tay lấy thêm.",
        ],
      },
      {
        heading: "2. Bảo vệ giá bán lẻ nhờ hệ thống kho sỉ ẩn giá công khai",
        paragraphs: [
          "Một rủi ro lớn khi lấy sỉ trên các sàn công khai là khách lẻ tự tra được giá gốc và so sánh ngược lại với shop. LyePet WholeSale khóa toàn bộ bảng giá sỉ sau tài khoản đại lý đã xác thực, giúp chủ Pet Shop yên tâm định giá và tư vấn dịch vụ tại cửa hàng.",
        ],
      },
    ],
    faqs: [
      {
        q: "LyePet WholeSale có gửi ảnh sản phẩm sạch không dính giá sỉ để shop đăng bán không?",
        a: "Có. Toàn bộ ảnh sản phẩm phụ kiện và balo trên hệ thống đều sạch, sắc nét để đại lý dùng tư vấn khách; riêng giá sỉ và tài khoản đại lý được bảo mật hoàn toàn.",
      },
    ],
  },
];

export function getGuideBySlug(slug: string): PetShopGuide | undefined {
  return PETSHOP_GUIDES.find((g) => g.slug === slug);
}
