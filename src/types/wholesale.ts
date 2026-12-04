import type { TierPrice } from "@/lib/text";

export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "INCOMING";

export interface CatalogVariantDTO {
  id: string;
  sku: string;
  barcode: string | null;
  variantName: string;
  color: string;
  size: string;
  dimensions: string;
  imageUrl: string;
  packUnit: string;
  packSize: number;
  moq: number;
  /** null when user is Guest (price gated) */
  wholesalePrice: number | null;
  tierPrices: TierPrice[];
  stockQty: number;
  stockStatus: StockStatus;
}

export interface CatalogProductDTO {
  id: string;
  code: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  images: string[];
  colors: string;
  dimensions: string;
  stockNote: string;
  tags: string[];
  category: { id: string; name: string; slug: string; sortOrder: number };
  brand: { id: string; name: string; slug: string };
  variants: CatalogVariantDTO[];
  minWholesalePrice: number | null;
  maxWholesalePrice: number | null;
  totalStock: number;
}

export interface FacetOption {
  id: string;
  name: string;
  slug: string;
  count: number;
}

export interface TagFacetOption {
  id: string;
  name: string;
  slug: string;
  color: string;
  count: number;
}

export interface CatalogResponseDTO {
  isAuthenticated: boolean;
  products: CatalogProductDTO[];
  total: number;
  facets: {
    categories: FacetOption[];
    brands: FacetOption[];
    tags: TagFacetOption[];
  };
}

export interface CartItem {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  imageUrl: string;
  packUnit: string;
  packSize: number;
  moq: number;
  basePrice: number;
  tierPrices: TierPrice[];
  stockQty: number;
  quantity: number;
  note?: string;
}

export interface QuickLookupMatch {
  inputLine: number;
  rawSku: string;
  requestedQty: number;
  normalizedQty: number;
  status: "OK" | "NOT_FOUND" | "OUT_OF_STOCK" | "EXCEEDS_STOCK";
  message?: string;
  variant?: {
    id: string;
    productId: string;
    productName: string;
    variantName: string;
    sku: string;
    imageUrl: string;
    packUnit: string;
    packSize: number;
    moq: number;
    wholesalePrice: number;
    tierPrices: TierPrice[];
    stockQty: number;
  };
}
