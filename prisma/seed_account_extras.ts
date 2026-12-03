import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const vouchers = [
    {
      code: "PTPET100K",
      title: "Giảm ngay 100.000₫ cho đơn sỉ",
      description: "Áp dụng cho mọi đơn hàng phụ kiện thú cưng từ 2.000.000₫ trở lên.",
      discountType: "FIXED",
      discountValue: 100_000,
      minOrderValue: 2_000_000,
      maxDiscount: 100_000,
      expiresAt: new Date("2027-06-30T23:59:59Z"),
      isActive: true,
    },
    {
      code: "SI5PHANTRAM",
      title: "Chiết khấu thêm 5% đơn lớn",
      description: "Giảm 5% (tối đa 350.000₫) cho đại lý gom đơn từ 5.000.000₫.",
      discountType: "PERCENT",
      discountValue: 5,
      minOrderValue: 5_000_000,
      maxDiscount: 350_000,
      expiresAt: new Date("2027-06-30T23:59:59Z"),
      isActive: true,
    },
    {
      code: "CHAO50K",
      title: "Ưu đãi đại lý mới giảm 50.000₫",
      description: "Hỗ trợ chi phí vận chuyển / chành xe cho đơn từ 1.000.000₫.",
      discountType: "FIXED",
      discountValue: 50_000,
      minOrderValue: 1_000_000,
      maxDiscount: 50_000,
      expiresAt: new Date("2027-06-30T23:59:59Z"),
      isActive: true,
    },
  ];

  for (const v of vouchers) {
    await prisma.voucher.upsert({
      where: { code: v.code },
      update: v,
      create: v,
    });
  }

  const users = await prisma.user.findMany({ where: { role: "CUSTOMER" } });
  for (const u of users) {
    const count = await prisma.notification.count({ where: { userId: u.id } });
    if (count === 0) {
      await prisma.notification.createMany({
        data: [
          {
            userId: u.id,
            title: "Chào mừng đại lý đến với cổng sỉ PT.PET T12-2026!",
            message:
              "Toàn bộ 197 mẫu balo, túi, nhà ngủ, đệm, dây dắt & phụ kiện đã có bảng giá sỉ mới nhất. Đơn đầu tiên chỉ cần cọc trước 300.000₫.",
            type: "SYSTEM",
            linkUrl: "/",
            isRead: false,
          },
          {
            userId: u.id,
            title: "Bạn có 3 Voucher ưu đãi sỉ đang hiệu lực",
            message:
              "Nhập mã CHAO50K, PTPET100K hoặc SI5PHANTRAM tại bước đặt hàng để nhận chiết khấu trực tiếp.",
            type: "VOUCHER",
            linkUrl: "/account?tab=vouchers",
            isRead: false,
          },
        ],
      });
    }
  }

  console.log("Seeded vouchers & welcome notifications successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
