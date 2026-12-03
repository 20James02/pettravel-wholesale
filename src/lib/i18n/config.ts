export type Locale = "vi" | "en" | "th" | "id" | "ms" | "km" | "lo";

export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_COOKIE = "ptw_locale";

export interface LocaleMeta {
  code: Locale;
  shortCode: string;
  nativeName: string;
  englishName: string;
}

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  { code: "vi", shortCode: "VN", nativeName: "Tiếng Việt", englishName: "Vietnamese" },
  { code: "en", shortCode: "EN", nativeName: "English", englishName: "English (ASEAN)" },
  { code: "th", shortCode: "TH", nativeName: "ภาษาไทย", englishName: "Thai" },
  { code: "id", shortCode: "ID", nativeName: "Bahasa Indonesia", englishName: "Indonesian" },
  { code: "ms", shortCode: "MY", nativeName: "Bahasa Melayu", englishName: "Malay" },
  { code: "km", shortCode: "KH", nativeName: "ភាសាខ្មែរ", englishName: "Khmer" },
  { code: "lo", shortCode: "LA", nativeName: "ພາສາລາວ", englishName: "Lao" },
];

export function isValidLocale(val: string | null | undefined): val is Locale {
  return SUPPORTED_LOCALES.some((l) => l.code === val);
}
