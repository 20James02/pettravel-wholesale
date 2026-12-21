export interface GroupableOrderItem {
  id?: string;
  key?: string;
  variantId?: string | null;
  productId?: string | null;
  productCode?: string;
  productName: string;
  productImageUrl?: string;
  categoryId?: string | null;
  categoryName?: string;
  categorySortOrder?: number;
  variantSortOrder?: number;
  sku: string;
  variantName: string;
  color?: string;
  size?: string;
  imageUrl?: string;
  packUnit?: string;
  quantity: number;
  unitPrice: number;
  lineTotal?: number;
  note?: string;
}

export interface ProductOrderGroup<T extends GroupableOrderItem> {
  groupKey: string;
  productId: string | null;
  productCode: string;
  productName: string;
  productImageUrl: string;
  categoryKey: string;
  categoryName: string;
  categorySortOrder: number;
  totalQty: number;
  totalAmount: number;
  items: T[];
}

export interface CategoryOrderGroup<T extends GroupableOrderItem> {
  categoryKey: string;
  categoryName: string;
  categorySortOrder: number;
  totalQty: number;
  totalAmount: number;
  productCount: number;
  products: ProductOrderGroup<T>[];
}

const SIZE_RANK: Record<string, number> = {
  XXS: 1,
  XS: 2,
  S: 3,
  M: 4,
  L: 5,
  XL: 6,
  XXL: 7,
  "2XL": 7,
  "3XL": 8,
  "4XL": 9,
  "5XL": 10,
  "6XL": 11,
};

function getSizeRank(item: GroupableOrderItem): number {
  const raw = (item.size || "").trim().toUpperCase();
  if (raw && SIZE_RANK[raw] !== undefined) return SIZE_RANK[raw];
  const m = item.variantName.match(/\b(XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL|6XL)\b/i);
  if (m) {
    const key = m[1].toUpperCase();
    if (SIZE_RANK[key] !== undefined) return SIZE_RANK[key];
  }
  return 999;
}

function deriveProductCode(item: GroupableOrderItem): string {
  if (item.productCode && item.productCode.trim()) return item.productCode.trim();
  const sku = (item.sku || "").trim();
  if (!sku) return "";
  const idx = sku.indexOf("-");
  return idx > 0 ? sku.slice(0, idx) : sku;
}

function getLineTotal(item: GroupableOrderItem): number {
  if (typeof item.lineTotal === "number" && Number.isFinite(item.lineTotal)) {
    return item.lineTotal;
  }
  return item.quantity * item.unitPrice;
}

/**
 * Sorts order items deterministically:
 *   1. Category (sortOrder ASC, then categoryName VI natural sort)
 *   2. Product (productCode / productName VI natural sort)
 *   3. Variant (exact variantSortOrder from Product.variants ASC, fallback size rank -> SKU natural sort)
 */
export function sortOrderItems<T extends GroupableOrderItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const catOrderA =
      typeof a.categorySortOrder === "number" ? a.categorySortOrder : 999999;
    const catOrderB =
      typeof b.categorySortOrder === "number" ? b.categorySortOrder : 999999;
    if (catOrderA !== catOrderB) return catOrderA - catOrderB;

    const catNameA = (a.categoryName || "Khác").trim();
    const catNameB = (b.categoryName || "Khác").trim();
    const catCmp = catNameA.localeCompare(catNameB, "vi", {
      numeric: true,
      sensitivity: "base",
    });
    if (catCmp !== 0) return catCmp;

    const codeA = deriveProductCode(a);
    const codeB = deriveProductCode(b);
    const codeCmp = codeA.localeCompare(codeB, "vi", {
      numeric: true,
      sensitivity: "base",
    });
    if (codeCmp !== 0) return codeCmp;

    const nameCmp = (a.productName || "").localeCompare(b.productName || "", "vi", {
      numeric: true,
      sensitivity: "base",
    });
    if (nameCmp !== 0) return nameCmp;

    const varOrderA =
      typeof a.variantSortOrder === "number" ? a.variantSortOrder : 999999;
    const varOrderB =
      typeof b.variantSortOrder === "number" ? b.variantSortOrder : 999999;
    if (varOrderA !== varOrderB) return varOrderA - varOrderB;

    const sizeCmp = getSizeRank(a) - getSizeRank(b);
    if (sizeCmp !== 0) return sizeCmp;

    return (a.sku || "").localeCompare(b.sku || "", "vi", {
      numeric: true,
      sensitivity: "base",
    });
  });
}

/**
 * Groups sorted order items into:
 *   Category -> Product (merging all variants of the same product together) -> Variants (in exact order)
 */
export function groupOrderItems<T extends GroupableOrderItem>(
  items: T[]
): CategoryOrderGroup<T>[] {
  const sorted = sortOrderItems(items);
  const categoryMap = new Map<string, CategoryOrderGroup<T>>();

  for (const item of sorted) {
    const categoryName = (item.categoryName || "").trim() || "Sản phẩm khác";
    const categorySortOrder =
      typeof item.categorySortOrder === "number" ? item.categorySortOrder : 999999;
    const categoryKey = item.categoryId || `cat:${categoryName.toLowerCase()}`;

    let catGroup = categoryMap.get(categoryKey);
    if (!catGroup) {
      catGroup = {
        categoryKey,
        categoryName,
        categorySortOrder,
        totalQty: 0,
        totalAmount: 0,
        productCount: 0,
        products: [],
      };
      categoryMap.set(categoryKey, catGroup);
    }

    const productCode = deriveProductCode(item);
    const productKey =
      item.productId ||
      (productCode ? `code:${productCode.toLowerCase()}` : `name:${item.productName.toLowerCase()}`);

    let prodGroup = catGroup.products.find((p) => p.groupKey === productKey);
    if (!prodGroup) {
      prodGroup = {
        groupKey: productKey,
        productId: item.productId || null,
        productCode,
        productName: item.productName,
        productImageUrl: item.productImageUrl || item.imageUrl || "",
        categoryKey,
        categoryName,
        categorySortOrder,
        totalQty: 0,
        totalAmount: 0,
        items: [],
      };
      catGroup.products.push(prodGroup);
      catGroup.productCount += 1;
    } else if (!prodGroup.productImageUrl && (item.productImageUrl || item.imageUrl)) {
      prodGroup.productImageUrl = item.productImageUrl || item.imageUrl || "";
    }

    const lineTotal = getLineTotal(item);
    prodGroup.items.push(item);
    prodGroup.totalQty += item.quantity;
    prodGroup.totalAmount += lineTotal;

    catGroup.totalQty += item.quantity;
    catGroup.totalAmount += lineTotal;
  }

  return Array.from(categoryMap.values());
}
