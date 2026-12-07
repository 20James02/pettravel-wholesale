"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Lock,
  MessageCircle,
  Plus,
  Check,
  Share2,
  Package,
  Truck,
  ShieldCheck,
  Ruler,
  Layers,
  Grid3X3,
} from "lucide-react";
import { ColorSizeMatrixPicker } from "@/components/ColorSizeMatrixPicker";
import { useCartStore } from "@/store/cart-store";
import { useContactChannel } from "@/components/ContactChannelProvider";
import { useI18n } from "@/components/I18nProvider";
import {
  cleanDimensionText,
  formatVnd,
  getEffectiveUnitPrice,
  isDefaultVariantLabel,
  type TierPrice,
} from "@/lib/text";
import { trackAnalyticsEvent } from "@/lib/analytics-client";
import { firePixelEvent } from "@/components/MarketingPixels";

export interface ProductDetailVariant {
  id: string;
  sku: string;
  variantName: string;
  color: string;
  size: string;
  dimensions: string;
  imageUrl: string;
  packUnit: string;
  packSize: number;
  moq: number;
  wholesalePrice: number | null;
  tierPrices: TierPrice[];
  stockQty: number;
  stockStatus: string;
}

export interface ProductDetailDTO {
  id: string;
  code: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  images: string[];
  dimensions: string;
  categoryName: string;
  categorySlug: string;
  brandName: string;
  totalStock: number;
  hideStampedPhoto: boolean;
  isAuthenticated: boolean;
  variants: ProductDetailVariant[];
}

export function ProductDetailClient({
  product,
}: {
  product: ProductDetailDTO;
}) {
  const contact = useContactChannel();
  const { ui, formatPrice, formatUsd } = useI18n();
  const addItem = useCartStore((s) => s.addItem);

  const fallbackColor = product.variants[0]?.color || "Standard";
  const fallbackSize =
    product.variants[0]?.size || product.variants[0]?.variantName || "Standard";

  const colors = useMemo(
    () =>
      Array.from(
        new Set(product.variants.map((v) => v.color || fallbackColor))
      ),
    [product.variants, fallbackColor]
  );

  const defaultVar =
    product.variants.find((v) => v.stockQty > 0) || product.variants[0];

  const [selectedVariantId, setSelectedVariantId] = useState(
    defaultVar?.id || ""
  );
  const [activeImage, setActiveImage] = useState(
    product.images[0] || product.imageUrl || "/brand-logo.png"
  );
  const [qty, setQty] = useState(defaultVar?.moq || 1);
  const [justAdded, setJustAdded] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [pickerMode, setPickerMode] = useState<"step" | "matrix">("step");

  useEffect(() => {
    firePixelEvent("ViewContent", {
      content_name: product.name,
      content_ids: [product.code],
      content_category: product.categoryName,
    });
  }, [product.code, product.name, product.categoryName]);

  useEffect(() => {
    const dv =
      product.variants.find((v) => v.stockQty > 0) || product.variants[0];
    if (dv) {
      setSelectedVariantId(dv.id);
    }
    // Reset only when navigating to a different product, preserving variant across locale switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const distinctSizesCount = useMemo(
    () =>
      new Set(
        product.variants.map((v) => v.size || v.variantName || fallbackSize)
      ).size,
    [product.variants, fallbackSize]
  );
  const nonDefaultColorsCount = useMemo(
    () => colors.filter((c) => !isDefaultVariantLabel(c)).length,
    [colors]
  );
  const supportsMatrix = nonDefaultColorsCount >= 2 && distinctSizesCount >= 2;

  const activeVariant = useMemo(() => {
    return (
      product.variants.find((v) => v.id === selectedVariantId) ||
      defaultVar ||
      product.variants[0]
    );
  }, [product.variants, selectedVariantId, defaultVar]);

  const selectedColor = activeVariant?.color || fallbackColor;

  const sizesForColor = useMemo(() => {
    const matched = product.variants.filter(
      (v) => (v.color || fallbackColor) === selectedColor
    );
    return matched.length > 0 ? matched : product.variants;
  }, [product.variants, selectedColor, fallbackColor]);

  const effectivePrice =
    product.isAuthenticated &&
    activeVariant &&
    activeVariant.wholesalePrice !== null
      ? getEffectiveUnitPrice(
          activeVariant.wholesalePrice,
          activeVariant.tierPrices,
          Math.max(activeVariant.moq, qty)
        )
      : null;

  const handleAddToCart = () => {
    if (
      !product.isAuthenticated ||
      !activeVariant ||
      activeVariant.wholesalePrice === null ||
      activeVariant.stockQty <= 0
    ) {
      return;
    }
    const safeQty = Math.min(activeVariant.stockQty, Math.max(1, qty));
    addItem(
      {
        variantId: activeVariant.id,
        productId: product.id,
        productName: product.name,
        variantName: activeVariant.variantName,
        sku: activeVariant.sku,
        imageUrl: activeVariant.imageUrl || product.imageUrl,
        packUnit: activeVariant.packUnit,
        packSize: activeVariant.packSize,
        moq: activeVariant.moq,
        basePrice: activeVariant.wholesalePrice,
        tierPrices: activeVariant.tierPrices,
        stockQty: activeVariant.stockQty,
      },
      safeQty
    );
    trackAnalyticsEvent({
      eventType: "ADD_TO_CART",
      productId: product.id,
      productCode: product.code,
      sku: activeVariant.sku,
      value: safeQty,
    });
    firePixelEvent("AddToCart", {
      content_name: product.name,
      content_ids: [activeVariant.sku],
      value: effectivePrice ? effectivePrice * safeQty : undefined,
      currency: "VND",
    });
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1500);
  };

  const handleShare = () => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    const text = `${product.code} - ${product.name} (${product.categoryName}) — ${ui.shareClipboardSuffix}:\n${url}`;
    navigator.clipboard?.writeText(text);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
  };

  const directChatHref = contact.buildProductChatUrl(
    product.code,
    product.name
  );
  const cleanDim = cleanDimensionText(
    activeVariant?.dimensions || product.dimensions
  );

  return (
    <div className="grid grid-cols-1 gap-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:grid-cols-12">
      {/* Left: Image Gallery */}
      <div className="space-y-3 lg:col-span-5">
        <div className="relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <img
            src={activeImage || "/brand-logo.png"}
            alt={`${product.code} - ${product.name}`}
            className="h-full w-full object-contain p-2"
          />
          {product.hideStampedPhoto && (
            <div className="absolute inset-x-3 bottom-3 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-center text-[11px] font-semibold text-amber-900 shadow-xs">
              <Lock className="mr-1 inline h-3.5 w-3.5" />
              {ui.stampedPhotoNotice}
              <a
                href={directChatHref}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  contact.isWhatsApp
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {ui.askModelChat}
              </a>
            </div>
          )}
        </div>

        {!product.hideStampedPhoto && product.images.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {product.images.slice(0, 12).map((img, i) => (
              <button
                key={`${img}-${i}`}
                type="button"
                onClick={() => setActiveImage(img)}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-slate-50 transition-all ${
                  activeImage === img
                    ? "border-teal-700 ring-2 ring-teal-100"
                    : "border-slate-200 hover:border-teal-400"
                }`}
              >
                <img
                  src={img}
                  alt={`${product.name} #${i + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right: Info, Color/Size Selector & Wholesale Action */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                {product.code}
              </span>
              <Link
                href={`/danh-muc/${product.categorySlug}`}
                className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                {product.categoryName}
              </Link>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {product.variants.length} {ui.variantsUnit}
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900 sm:text-2xl">
              {product.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {ui.copiedLink}
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                {ui.shareModel}
              </>
            )}
          </button>
        </div>

        {/* Meta strip */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {cleanDim && (
            <span className="inline-flex items-center gap-1">
              <Ruler className="h-3.5 w-3.5 text-teal-700" />
              {ui.dimensionsLabel}: <b>{cleanDim}</b>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Package className="h-3.5 w-3.5 text-teal-700" />
            {ui.totalStockLabel}: <b className="text-emerald-700">{product.totalStock}</b>
          </span>
          {activeVariant && (
            <span className="font-mono text-[11px] text-slate-400">
              SKU: {activeVariant.sku}
            </span>
          )}
        </div>

        {/* Price or Guest Lock Box */}
        {product.isAuthenticated && effectivePrice !== null && activeVariant ? (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase text-teal-800">
                  {ui.dealerPrice}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums text-teal-700">
                    {formatVnd(effectivePrice)}
                  </span>
                  {formatUsd(effectivePrice) && (
                    <span className="rounded-md bg-teal-100/80 px-2 py-0.5 font-mono text-xs font-bold text-teal-900">
                      {formatUsd(effectivePrice)}
                    </span>
                  )}
                  <span className="text-xs font-normal text-slate-500">
                    /{activeVariant.packUnit}
                  </span>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  activeVariant.stockQty <= 0
                    ? "bg-rose-100 text-rose-700"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {activeVariant.stockQty > 0
                  ? `${ui.inStock}: ${activeVariant.stockQty}`
                  : ui.outOfStock}
              </span>
            </div>
            {activeVariant.tierPrices.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-teal-200/70 pt-2.5 text-[11px]">
                {activeVariant.tierPrices.map((tp) => (
                  <span
                    key={tp.minQty}
                    className="rounded-lg bg-white px-2 py-1 font-semibold text-teal-900 shadow-2xs"
                  >
                    {ui.tierFromPrefix} {tp.minQty}+: <b>{formatPrice(tp.price)}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="space-y-2 text-xs">
                <div className="font-bold text-amber-950">
                  {ui.guestPriceTitle}
                </div>
                <p className="leading-relaxed text-amber-900/90">
                  {ui.guestPriceDesc}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <Lock className="h-3.5 w-3.5" /> {ui.loginToSeePrice}
                  </Link>
                  <Link
                    href="/chinh-sach-si"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-700 bg-white px-4 py-2 text-xs font-bold text-teal-800 hover:bg-teal-50"
                  >
                    {ui.register30s}
                  </Link>
                  <a
                    href={directChatHref}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white ${
                      contact.isWhatsApp
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-blue-600 hover:bg-blue-700"
                    }`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />{" "}
                    {ui.askModelChat}
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2-Step Color & Size Picker OR Bulk Matrix */}
        {supportsMatrix && (
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setPickerMode("step")}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                pickerMode === "step"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {ui.selectOneByOne}
            </button>
            <button
              type="button"
              onClick={() => setPickerMode("matrix")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                pickerMode === "matrix"
                  ? "bg-teal-700 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              {ui.bulkMatrixTab}
            </button>
          </div>
        )}

        {supportsMatrix && pickerMode === "matrix" ? (
          <ColorSizeMatrixPicker
            productId={product.id}
            productCode={product.code}
            productName={product.name}
            productImageUrl={product.imageUrl}
            variants={product.variants}
            isAuthenticated={product.isAuthenticated}
            onSelectColorImage={(imgUrl, color) => {
              const matched = product.variants.find(
                (v) => (v.color || fallbackColor) === color
              );
              if (matched) setSelectedVariantId(matched.id);
              if (!product.hideStampedPhoto && imgUrl) {
                setActiveImage(imgUrl);
              }
            }}
          />
        ) : (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
          {colors.length > 1 && (
            <div>
              <div className="mb-1.5 font-bold text-slate-700">
                {ui.colorStep} ({colors.length}):{" "}
                <span className="text-teal-700">{selectedColor}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {colors.map((cl) => (
                  <button
                    key={cl}
                    type="button"
                    onClick={() => {
                      const curSize =
                        activeVariant?.size ||
                        activeVariant?.variantName ||
                        fallbackSize;
                      const exactForColor = product.variants.find(
                        (v) =>
                          (v.color || fallbackColor) === cl &&
                          (v.size || v.variantName || fallbackSize) === curSize
                      );
                      const firstForColor =
                        exactForColor ||
                        product.variants.find(
                          (v) =>
                            (v.color || fallbackColor) === cl && v.stockQty > 0
                        ) ||
                        product.variants.find(
                          (v) => (v.color || fallbackColor) === cl
                        );
                      if (firstForColor) {
                        setSelectedVariantId(firstForColor.id);
                        if (!product.hideStampedPhoto && firstForColor.imageUrl) {
                          setActiveImage(firstForColor.imageUrl);
                        }
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      selectedColor === cl
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-teal-500"
                    }`}
                  >
                    {cl}
                  </button>
                ))}
              </div>
              <a
                href={directChatHref}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  contact.isWhatsApp
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {ui.askModelChat}
              </a>
            </div>
          )}

          <div>
            <div className="mb-1.5 font-bold text-slate-700">
              {colors.length > 1 ? `${ui.sizeStep}:` : `${ui.variantStep}:`}{" "}
              <span className="text-teal-700">
                {activeVariant?.size || activeVariant?.variantName}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sizesForColor.map((v) => {
                const szLabel = v.size || v.variantName || fallbackSize;
                const isSelected = activeVariant?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSelectedVariantId(v.id);
                      if (!product.hideStampedPhoto && v.imageUrl) {
                        setActiveImage(v.imageUrl);
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      isSelected
                        ? "border-teal-700 bg-teal-700 text-white"
                        : v.stockQty <= 0
                          ? "border-slate-200 bg-slate-100 text-slate-400"
                          : "border-slate-200 bg-white text-slate-800 hover:border-teal-500"
                    }`}
                  >
                    {szLabel}{" "}
                    <span className="opacity-75">
                      ({v.stockQty > 0 ? `${ui.leftPrefix} ${v.stockQty}` : ui.outOfStockShort})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Authenticated Add-to-Cart Bar */}
          {product.isAuthenticated && activeVariant && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5">
                <label className="font-bold text-slate-700">{ui.qtyLabel}:</label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, activeVariant.stockQty)}
                  disabled={activeVariant.stockQty <= 0}
                  value={qty}
                  onChange={(e) =>
                    setQty(
                      Math.min(
                        Math.max(1, activeVariant.stockQty),
                        Math.max(1, parseInt(e.target.value || "1", 10))
                      )
                    )
                  }
                  className="h-10 w-20 rounded-xl border border-slate-300 bg-white px-2.5 text-right font-mono text-sm font-bold"
                />
              </div>
              <button
                type="button"
                disabled={activeVariant.stockQty <= 0}
                onClick={handleAddToCart}
                className={`inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-xs transition-colors disabled:bg-slate-300 disabled:text-slate-500 ${
                  justAdded
                    ? "bg-emerald-600"
                    : "bg-teal-700 hover:bg-teal-800"
                }`}
              >
                {justAdded ? (
                  <>
                    <Check className="h-4 w-4" /> {ui.addedToCart}
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" /> {ui.addToCart}
                  </>
                )}
              </button>
              <a
                href={directChatHref}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  contact.isWhatsApp
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {ui.askModelChat}
              </a>
            </div>
          )}
        </div>
        )}

        {/* Description & B2B Promises */}
        {product.description && (
          <div className="space-y-1 text-xs leading-relaxed text-slate-600">
            <h2 className="font-bold text-slate-900">{ui.descriptionTitle}</h2>
            <p className="whitespace-pre-line">{product.description}</p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-600 sm:grid-cols-3">
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2.5">
            <Layers className="h-4 w-4 shrink-0 text-teal-700" />
            {ui.promiseMix2m}
          </div>
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2.5">
            <Truck className="h-4 w-4 shrink-0 text-teal-700" />
            {ui.promiseCargo}
          </div>
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
            {ui.promiseEinvoice}
          </div>
        </div>
      </div>
    </div>
  );
}
