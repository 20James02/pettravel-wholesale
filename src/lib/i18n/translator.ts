import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { normalizeVietnamese } from "@/lib/text";
import { SUPPORTED_LOCALES, type Locale } from "./config";

// High-accuracy instant domain glossary for colors, units, and stock statuses
const GLOSSARY: Record<string, Partial<Record<Locale, string>>> = {
  "mac dinh": {
    vi: "Mặc định",
    en: "Standard",
    th: "มาตรฐาน",
    id: "Standar",
    ms: "Piawai",
    km: "ស្តង់ដារ",
    lo: "ມາດຕະຖານ",
  },
  "tieu chuan": {
    vi: "Tiêu chuẩn",
    en: "Standard",
    th: "มาตรฐาน",
    id: "Standar",
    ms: "Piawai",
    km: "ស្តង់ដារ",
    lo: "ມາດຕະຖານ",
  },
  "cai": {
    vi: "Cái",
    en: "pc",
    th: "ชิ้น",
    id: "pcs",
    ms: "unit",
    km: "គ្រឿង",
    lo: "ອັນ",
  },
  "set": {
    vi: "Set",
    en: "Set",
    th: "เซ็ต",
    id: "Set",
    ms: "Set",
    km: "ឈុត",
    lo: "ຊຸດ",
  },
  "xanh la": {
    vi: "Xanh lá",
    en: "Green",
    th: "สีเขียว",
    id: "Hijau",
    ms: "Hijau",
    km: "បៃតង",
    lo: "ສີຂຽວ",
  },
  "vang": {
    vi: "Vàng",
    en: "Yellow",
    th: "สีเหลือง",
    id: "Kuning",
    ms: "Kuning",
    km: "លឿង",
    lo: "ສີເຫຼືອງ",
  },
  "hong": {
    vi: "Hồng",
    en: "Pink",
    th: "สีชมพู",
    id: "Merah Muda",
    ms: "Merah Jambu",
    km: "ផ្កាឈូក",
    lo: "ສີບົວ",
  },
  "xam": {
    vi: "Xám",
    en: "Gray",
    th: "สีเทา",
    id: "Abu-abu",
    ms: "Kelabu",
    km: "ប្រផេះ",
    lo: "ສີເທົາ",
  },
  "xanh duong": {
    vi: "Xanh dương",
    en: "Blue",
    th: "สีน้ำเงิน",
    id: "Biru",
    ms: "Biru",
    km: "ខៀវ",
    lo: "ສີຟ້າ",
  },
  "den": {
    vi: "Đen",
    en: "Black",
    th: "สีดำ",
    id: "Hitam",
    ms: "Hitam",
    km: "ខ្មៅ",
    lo: "ສີດຳ",
  },
  "trang": {
    vi: "Trắng",
    en: "White",
    th: "สีขาว",
    id: "Putih",
    ms: "Putih",
    km: "ស",
    lo: "ສີຂາວ",
  },
  "nau": {
    vi: "Nâu",
    en: "Brown",
    th: "สีน้ำตาล",
    id: "Cokelat",
    ms: "Coklat",
    km: "ត្នោត",
    lo: "ສີນ້ຳຕານ",
  },
  "tim": {
    vi: "Tím",
    en: "Purple",
    th: "สีม่วง",
    id: "Ungu",
    ms: "Ungu",
    km: "ស្វាយ",
    lo: "ສີມ່ວງ",
  },
  "cam": {
    vi: "Cam",
    en: "Orange",
    th: "สีส้ม",
    id: "Oranye",
    ms: "Jingga",
    km: "ទឹកក្រូច",
    lo: "ສີສົ້ມ",
  },
  "do": {
    vi: "Đỏ",
    en: "Red",
    th: "สีแดง",
    id: "Merah",
    ms: "Merah",
    km: "ក្រហម",
    lo: "ສີແດງ",
  },
  "kem": {
    vi: "Kem",
    en: "Cream",
    th: "สีครีม",
    id: "Krem",
    ms: "Krim",
    km: "ពណ៌ក្រែម",
    lo: "ສີຄີມ",
  },
  "be": {
    vi: "Be",
    en: "Beige",
    th: "สีเบจ",
    id: "Beige",
    ms: "Beige",
    km: "ពណ៌បន៍ត្នោតខ្ចី",
    lo: "ສີເບຈ",
  },
  "xanh reu": {
    vi: "Xanh rêu",
    en: "Moss Green",
    th: "เขียวขี้ม้า",
    id: "Hijau Lumut",
    ms: "Hijau Lumut",
    km: "បៃតងចាស់",
    lo: "ສີຂຽວແກ່",
  },
  "xanh ngoc": {
    vi: "Xanh ngọc",
    en: "Mint Teal",
    th: "เขียวมิ้นต์",
    id: "Hijau Tosca",
    ms: "Hijau Zamrud",
    km: "បៃតងត្បូង",
    lo: "ສີຂຽວມິ້ນ",
  },
  "xanh mint": {
    vi: "Xanh mint",
    en: "Mint Green",
    th: "เขียวมิ้นต์",
    id: "Hijau Mint",
    ms: "Hijau Pudina",
    km: "បៃតងមីន",
    lo: "ສີຂຽວມິ້ນ",
  },
  "dang ve": {
    vi: "Đang về",
    en: "Restocking",
    th: "กำลังเข้า",
    id: "Segera Restok",
    ms: "Akan Tiba",
    km: "កំពុងមកដល់",
    lo: "ກຳລັງເຂົ້າ",
  },
  "het hang": {
    vi: "Hết hàng",
    en: "Out of stock",
    th: "สินค้าหมด",
    id: "Stok habis",
    ms: "Habis stok",
    km: "អស់ស្តុក",
    lo: "ສິນຄ້າໝົດ",
  },
  "moi ve": {
    vi: "Mới về",
    en: "New Arrivals",
    th: "มาใหม่",
    id: "Baru Masuk",
    ms: "Baru Tiba",
    km: "ទំនិញថ្មី",
    lo: "ສິນຄ້າມາໃໝ່",
  },
  "ban chay": {
    vi: "Bán chạy",
    en: "Best Sellers",
    th: "ขายดี",
    id: "Terlaris",
    ms: "Terlaris",
    km: "លក់ដាច់បំផុត",
    lo: "ຂາຍດີ",
  },
  "nhieu size": {
    vi: "Nhiều size",
    en: "Multi-Size",
    th: "หลายไซส์",
    id: "Banyak Ukuran",
    ms: "Pelbagai Saiz",
    km: "ច្រើនទំហំ",
    lo: "ຫຼາຍໄຊສ໌",
  },
  "gia tot": {
    vi: "Giá tốt",
    en: "Best Value",
    th: "ราคาดี",
    id: "Harga Terbaik",
    ms: "Harga Terbaik",
    km: "តម្លៃល្អ",
    lo: "ລາຄາດີ",
  },
  "noi bat": {
    vi: "Nổi bật",
    en: "Featured",
    th: "แนะนำ",
    id: "Unggulan",
    ms: "Pilihan",
    km: "លេចធ្លោ",
    lo: "ໂດດເດັ່ນ",
  },
  "xanh": {
    vi: "Xanh",
    en: "Blue",
    th: "สีฟ้า",
    id: "Biru",
    ms: "Biru",
    km: "ខៀវ",
    lo: "ສີຟ້າ",
  },
  "kinh nghiem nhap si ao": {
    vi: "Kinh nghiệm nhập sỉ Áo",
    en: "Pet Apparel Wholesale Guide",
    th: "คู่มือนำเข้าเสื้อผ้าสัตว์เลี้ยง",
    id: "Panduan Grosir Pakaian Hewan",
    ms: "Panduan Borong Pakaian Haiwan",
    km: "មគ្គុទ្ទេសក៍លក់ដុំសម្លៀកបំពាក់សត្វ",
    lo: "ຄູ່ມືຂາຍສົ່ງເຄື່ອງນຸ່ງສັດລ້ຽງ",
  },
};

const memCache = new Map<string, string>();

function hashText(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 32);
}

async function fetchSingleEndpoint(
  url: string,
  mode: "single" | "clients5",
  timeoutMs = 4500
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (mode === "clients5") {
      if (Array.isArray(data) && typeof data[0] === "string") {
        return data[0].trim() || null;
      }
      if (
        Array.isArray(data) &&
        Array.isArray(data[0]) &&
        typeof data[0][0] === "string"
      ) {
        return data[0][0].trim() || null;
      }
      return null;
    }
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const joined = (data[0] as Array<[string]>)
      .map((part) => (Array.isArray(part) && typeof part[0] === "string" ? part[0] : ""))
      .join("");
    return joined.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchGoogleTranslate(
  text: string,
  targetLang: Locale
): Promise<string | null> {
  const sourceLang = targetLang === "vi" ? "auto" : "vi";
  const tl = encodeURIComponent(targetLang);
  const q = encodeURIComponent(text);

  const primary = await fetchSingleEndpoint(
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${tl}&dt=t&q=${q}`,
    "single"
  );
  if (primary) return primary;

  const fallbackClients5 = await fetchSingleEndpoint(
    `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sourceLang}&tl=${tl}&q=${q}`,
    "clients5"
  );
  if (fallbackClients5) return fallbackClients5;

  return fetchSingleEndpoint(
    `https://translate.google.com/translate_a/single?client=at&sl=${sourceLang}&tl=${tl}&dt=t&q=${q}`,
    "single"
  );
}

/**
 * Translate a batch of arbitrary strings into `targetLang` with:
 * 1) Instant domain glossary
 * 2) In-memory + persistent Prisma `TranslationCache`
 * 3) Live chunked auto-translation for unseen strings
 */
export async function translateTexts(
  texts: string[],
  targetLang: Locale
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniqueClean = Array.from(
    new Set(texts.map((t) => (t || "").trim()).filter((t) => t.length > 0))
  );

  if (uniqueClean.length === 0) return result;

  const missingAfterFast: Array<{ text: string; hash: string }> = [];

  for (const text of uniqueClean) {
    // Skip pure numbers/dimensions/SKU codes
    if (/^[A-Z0-9\s\-_./×x,:()]+$/i.test(text) && !/[a-zA-Z]{3,}/.test(text)) {
      result.set(text, text);
      continue;
    }

    // 1. Glossary lookup
    const norm = normalizeVietnamese(text);
    const gloss = GLOSSARY[norm]?.[targetLang];
    if (gloss) {
      result.set(text, gloss);
      continue;
    }

    // 2. Memory cache lookup
    const h = hashText(text);
    const memKey = `${targetLang}:${h}`;
    const memHit = memCache.get(memKey);
    if (memHit) {
      result.set(text, memHit);
      continue;
    }

    missingAfterFast.push({ text, hash: h });
  }

  if (missingAfterFast.length === 0) return result;

  // 3. Persistent DB cache lookup
  const dbRows = await prisma.translationCache.findMany({
    where: {
      targetLang,
      sourceHash: { in: missingAfterFast.map((m) => m.hash) },
    },
  });
  const dbMap = new Map(dbRows.map((r) => [r.sourceHash, r.translatedText]));

  const needLive: Array<{ text: string; hash: string }> = [];
  for (const item of missingAfterFast) {
    const hit = dbMap.get(item.hash);
    if (hit) {
      result.set(item.text, hit);
      memCache.set(`${targetLang}:${item.hash}`, hit);
    } else {
      needLive.push(item);
    }
  }

  if (needLive.length === 0) return result;

  // 4. Live batch auto-translation (newline-separated, safe concurrency of 3)
  const chunks: Array<Array<{ text: string; hash: string }>> = [];
  let curChunk: Array<{ text: string; hash: string }> = [];
  let curLen = 0;

  for (const item of needLive) {
    if (chunks.length >= 16) break;
    const cleanLine = item.text.replace(/\r?\n/g, " ").trim();
    const itemLen = cleanLine.length + 2;
    if (curChunk.length > 0 && (curLen + itemLen > 1200 || curChunk.length >= 15)) {
      chunks.push(curChunk);
      curChunk = [item];
      curLen = itemLen;
    } else {
      curChunk.push(item);
      curLen += itemLen;
    }
  }
  if (curChunk.length > 0 && chunks.length < 16) {
    chunks.push(curChunk);
  }

  const toPersist: Array<{
    sourceHash: string;
    targetLang: string;
    sourceText: string;
    translatedText: string;
  }> = [];

  // Run chunks in small batches of 3 to avoid rate limiting
  for (let i = 0; i < chunks.length; i += 3) {
    const batch = chunks.slice(i, i + 3);
    await Promise.all(
      batch.map(async (chunk) => {
        const joined = chunk
          .map((c) => c.text.replace(/\r?\n/g, " ").trim())
          .join("\n");
        const translatedBlock = await fetchGoogleTranslate(joined, targetLang);
        if (!translatedBlock) {
          for (const c of chunk) result.set(c.text, c.text);
          return;
        }

        const parts = translatedBlock
          .split(/\r?\n/)
          .map((p) => p.trim())
          .filter((p) => p.length > 0);
        if (parts.length === chunk.length) {
          chunk.forEach((c, idx) => {
            const out = parts[idx] || c.text;
            result.set(c.text, out);
            memCache.set(`${targetLang}:${c.hash}`, out);
            toPersist.push({
              sourceHash: c.hash,
              targetLang,
              sourceText: c.text,
              translatedText: out,
            });
          });
        } else {
          // Fallback: translate items in small parallel groups and ONLY persist successful translations
          for (let j = 0; j < chunk.length; j += 4) {
            const sub = chunk.slice(j, j + 4);
            await Promise.all(
              sub.map(async (c) => {
                const single = await fetchGoogleTranslate(c.text, targetLang);
                if (single) {
                  result.set(c.text, single);
                  memCache.set(`${targetLang}:${c.hash}`, single);
                  toPersist.push({
                    sourceHash: c.hash,
                    targetLang,
                    sourceText: c.text,
                    translatedText: single,
                  });
                } else {
                  result.set(c.text, c.text);
                }
              })
            );
          }
        }
      })
    );
  }

  // Fill any remaining unchunked items with original text
  for (const item of needLive) {
    if (!result.has(item.text)) {
      result.set(item.text, item.text);
    }
  }

  // Persist new translations into SQLite/Postgres cache
  if (toPersist.length > 0) {
    await Promise.all(
      toPersist.map((row) =>
        prisma.translationCache
          .upsert({
            where: {
              sourceHash_targetLang: {
                sourceHash: row.sourceHash,
                targetLang: row.targetLang,
              },
            },
            update: { translatedText: row.translatedText },
            create: row,
          })
          .catch(() => {})
      )
    );
  }

  return result;
}

/**
 * Called when Admin creates or edits a product/category/tag/post in Vietnamese:
 * automatically translates into all 6 foreign ASEAN languages in parallel and
 * persists into Prisma `TranslationCache` within a bounded serverless timeout.
 */
export async function prewarmAllLocales(
  texts: string[],
  timeoutMs = 6500
): Promise<void> {
  const clean = Array.from(
    new Set(texts.map((t) => (t || "").trim()).filter(Boolean))
  );
  if (clean.length === 0) return;

  const foreignLocales = SUPPORTED_LOCALES.filter((loc) => loc.code !== "vi");
  const work = Promise.all(
    foreignLocales.map((loc) =>
      translateTexts(clean, loc.code).catch(() => {})
    )
  ).then(() => {});

  if (timeoutMs <= 0) {
    await work;
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      work,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Translates stored OrderItem / QuickOrder line items (productName, variantName, packUnit)
 * using GLOSSARY + TranslationCache when locale !== "vi".
 */
export async function localizeLineItems<
  T extends { productName: string; variantName: string; packUnit: string },
>(items: T[], locale: Locale): Promise<T[]> {
  if (locale === "vi" || items.length === 0) return items;

  const texts: string[] = [];
  for (const it of items) {
    if (it.productName) texts.push(it.productName);
    if (it.packUnit) texts.push(it.packUnit);
    if (it.variantName) {
      const parts = it.variantName.split("·").map((s) => s.trim()).filter(Boolean);
      if (parts.length > 1) {
        texts.push(...parts);
      } else {
        texts.push(it.variantName);
      }
    }
  }

  const tMap = await translateTexts(texts, locale);
  const tr = (s: string) => (s ? tMap.get(s.trim()) || s : s);

  return items.map((it) => {
    let nextVariantName = it.variantName;
    if (it.variantName) {
      const parts = it.variantName.split("·").map((s) => s.trim()).filter(Boolean);
      nextVariantName =
        parts.length > 1 ? parts.map(tr).join(" · ") : tr(it.variantName);
    }
    return {
      ...it,
      productName: tr(it.productName),
      variantName: nextVariantName,
      packUnit: tr(it.packUnit),
    };
  });
}
