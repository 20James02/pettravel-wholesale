import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { normalizeVietnamese } from "../src/lib/text";

const prisma = new PrismaClient();

interface PdfVariant {
  sku: string;
  variantName: string;
  dimensions: string;
  packUnit: string;
  packSize: number;
  moq: number;
  wholesalePrice: number;
  stockQty: number;
  stockStatus: string;
  note: string;
}

interface PdfProduct {
  code: string;
  name: string;
  slug: string;
  categoryName: string;
  categorySlug: string;
  description: string;
  colors: string;
  dimensions: string;
  note: string;
  images: string[];
  variants: PdfVariant[];
  page: number;
}

const CATEGORY_ORDER: Record<string, number> = {
  "balo-van-chuyen": 1,
  "tui-van-chuyen": 2,
  "nha-ngu-thu-cung": 3,
  "dem-nam-thu-cung": 4,
  "o-may-nem-coi": 5,
  "day-dat-yem-thu-cung": 6,
  "bat-an-phu-kien": 7,
  "cham-soc-ve-sinh": 8,
  "do-choi-phu-kien": 9,
};

function parseColorList(raw: string): string[] {
  if (!raw) return ["Mặc định"];
  const cleaned = raw
    .replace(/\b(đa dạng|nhiều màu|ngẫu nhiên|như hình|giao ngẫu nhiên|tùy chọn)\b/gi, "")
    .replace(/[.;]+$/g, "")
    .trim();
  if (!cleaned) return ["Mặc định"];

  // Split by comma, slash, en-dash, or " - "
  const parts = cleaned
    .split(/[,/–—]|(?:\s+-\s+)/)
    .map((s) => s.trim().replace(/^[-–•:]+\s*/, ""))
    .filter((s) => s.length >= 2 && s.length <= 28);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const titled = p.charAt(0).toUpperCase() + p.slice(1);
    const key = normalizeVietnamese(titled);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(titled);
    }
  }
  return unique.length > 0 ? unique.slice(0, 8) : ["Mặc định"];
}

function makeColorCode(color: string): string {
  const norm = normalizeVietnamese(color).replace(/[^a-z0-9]/g, "").toUpperCase();
  return norm.slice(0, 5) || "DEF";
}

function deterministicStock(seedStr: string, baseStatus: string): { qty: number; status: string } {
  if (baseStatus === "INCOMING") return { qty: 0, status: "INCOMING" };
  if (baseStatus === "OUT_OF_STOCK") return { qty: 0, status: "OUT_OF_STOCK" };

  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 100000;
  }
  // Realistic varied stock across colors & sizes:
  // ~10% low stock (3..9), ~85% in stock (12..85), ~5% temporarily out (0)
  const bucket = hash % 20;
  if (bucket === 0) return { qty: 0, status: "OUT_OF_STOCK" };
  if (bucket <= 2) {
    const qty = 3 + (hash % 7);
    return { qty, status: "LOW_STOCK" };
  }
  const qty = 12 + (hash % 74);
  return { qty, status: "IN_STOCK" };
}

function extractCleanSizeLabel(variantName: string): string {
  // Strip trailing "(42x25x30cm)" from "Tiêu chuẩn (42x25x30cm)"
  return variantName.replace(/\s*\([^)]*cm[^)]*\)/gi, "").trim() || "Tiêu chuẩn";
}

async function main() {
  console.log("Seeding PT.PET T12-2026 catalog with Color x Size stock matrix...");

  const customerHash = await bcrypt.hash("123456", 12);
  const newDealerHash = await bcrypt.hash("Temp1234", 12);
  const adminHash = await bcrypt.hash("admin123", 12);

  await prisma.user.upsert({
    where: { phone: "0909123456" },
    update: {
      email: "daily@petshop.vn",
      businessType: "HOUSEHOLD",
      businessName: "Hộ Kinh Doanh PetHouse Quận 3",
      taxCode: "0312345678",
      taxAddress: "128 Nguyễn Đình Chiểu, Phường 6, Quận 3, TP.HCM",
      invoiceEmail: "ketoan@pethouseq3.vn",
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: false,
    },
    create: {
      email: "daily@petshop.vn",
      passwordHash: customerHash,
      fullName: "Nguyễn Minh Anh",
      shopName: "PetHouse Quận 3",
      phone: "0909123456",
      zaloPhone: "0909123456",
      address: "128 Nguyễn Đình Chiểu, Phường 6, Quận 3, TP.HCM",
      businessType: "HOUSEHOLD",
      businessName: "Hộ Kinh Doanh PetHouse Quận 3",
      taxCode: "0312345678",
      taxAddress: "128 Nguyễn Đình Chiểu, Phường 6, Quận 3, TP.HCM",
      invoiceEmail: "ketoan@pethouseq3.vn",
      role: "CUSTOMER",
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: false,
    },
  });

  // Demo dealer account just created by Admin -> must change password on first login
  await prisma.user.upsert({
    where: { phone: "0912345678" },
    update: {},
    create: {
      email: null,
      passwordHash: newDealerHash,
      fullName: "Trần Quốc Bảo",
      shopName: "Mèo Cưng Thủ Đức",
      phone: "0912345678",
      zaloPhone: "0912345678",
      address: "45 Võ Văn Ngân, TP. Thủ Đức, TP.HCM",
      businessType: "HOUSEHOLD",
      role: "CUSTOMER",
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: true,
    },
  });

  await prisma.user.upsert({
    where: { phone: "0901888999" },
    update: {
      email: "admin@pettravel.vn",
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: false,
    },
    create: {
      email: "admin@pettravel.vn",
      passwordHash: adminHash,
      fullName: "Quản trị PT.PET",
      shopName: "PT.PET Kho Sỉ Tổng",
      phone: "0901888999",
      zaloPhone: "0901888999",
      address: "Kho Tổng PT.PET, TP.HCM",
      role: "ADMIN",
      status: "ACTIVE",
      isActive: true,
      mustChangePassword: false,
    },
  });

  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.brand.deleteMany();

  const jsonPath = path.join(__dirname, "ptpet_catalog_t12_2026.json");
  const rawList: PdfProduct[] = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

  const defaultBrand = await prisma.brand.create({
    data: { name: "PT.PET", slug: "pt-pet" },
  });

  const catMap = new Map<string, string>();
  const usedSlugs = new Set<string>();
  const usedSkus = new Set<string>();

  for (const item of rawList) {
    let catId = catMap.get(item.categorySlug);
    if (!catId) {
      const cat = await prisma.category.create({
        data: {
          name: item.categoryName,
          slug: item.categorySlug,
          sortOrder: CATEGORY_ORDER[item.categorySlug] ?? 99,
        },
      });
      catId = cat.id;
      catMap.set(item.categorySlug, catId);
    }

    let uniqueSlug = item.slug || item.code.toLowerCase();
    let suffix = 2;
    while (usedSlugs.has(uniqueSlug)) {
      uniqueSlug = `${item.slug}-${suffix++}`;
    }
    usedSlugs.add(uniqueSlug);

    const colorList = parseColorList(item.colors);
    const hasMultiColor = colorList.length > 1;
    const hasMultiSize = item.variants.length > 1;

    const searchParts = [
      item.code,
      item.name,
      item.categoryName,
      item.colors,
      item.dimensions,
      item.description,
      ...colorList,
      ...item.variants.map((v) => `${v.sku} ${v.variantName} ${v.dimensions}`),
    ].join(" ");

    const tagsList: string[] = [];
    if (hasMultiSize) tagsList.push("multisize");
    if (hasMultiColor) tagsList.push("multicolor");
    if (
      item.code.startsWith("S0") ||
      item.code.startsWith("MS0") ||
      item.code.startsWith("D0")
    ) {
      tagsList.push("bestseller");
    }

    const product = await prisma.product.create({
      data: {
        code: item.code,
        name: item.name,
        slug: uniqueSlug,
        searchText: normalizeVietnamese(searchParts),
        description: item.description,
        imageUrl: item.images[0] || "/catalog-images/s01-1.webp",
        imagesJson: JSON.stringify(item.images),
        colors: hasMultiColor ? colorList.join(", ") : item.colors,
        dimensions: item.dimensions,
        stockNote: item.note,
        tags: tagsList.join(","),
        categoryId: catId,
        brandId: defaultBrand.id,
      },
    });

    const variantsToCreate = [];
    for (const v of item.variants) {
      const cleanSize = extractCleanSizeLabel(v.variantName);
      for (const color of colorList) {
        const baseSku =
          color === "Mặc định"
            ? v.sku.toUpperCase()
            : `${v.sku.toUpperCase()}-${makeColorCode(color)}`;
        let sku = baseSku;
        let skIdx = 2;
        while (usedSkus.has(sku)) {
          sku = `${baseSku}${skIdx++}`;
        }
        usedSkus.add(sku);

        const { qty, status } = deterministicStock(sku, v.stockStatus);
        const variantName =
          color === "Mặc định"
            ? cleanSize
            : cleanSize === "Tiêu chuẩn"
            ? color
            : `${cleanSize} · ${color}`;

        variantsToCreate.push({
          productId: product.id,
          sku,
          variantName,
          color,
          size: cleanSize,
          dimensions: v.dimensions,
          packUnit: v.packUnit || "Cái",
          packSize: v.packSize || 1,
          moq: v.moq || 1,
          wholesalePrice: v.wholesalePrice,
          tierPricesJson: "[]",
          stockQty: qty,
          stockStatus: status,
        });
      }
    }

    await prisma.productVariant.createMany({ data: variantsToCreate });
  }

  console.log(
    `Seeded ${rawList.length} products and ${usedSkus.size} Color x Size variants with independent stock!`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
