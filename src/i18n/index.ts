import { bangkokDate } from "@/lib/time";
import { sentence } from "./messages";

export const LANGUAGES = ["th", "en", "zh-Hant"] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABEL: Record<Language, string> = {
  th: "ไทย",
  en: "English",
  "zh-Hant": "繁體中文",
};

const ENGLISH_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

export type { MessageKey } from "./messages";
export { sentence as translate };

function parts(at: Date): { day: number; month: number; year: number } {
  const [year, month, day] = bangkokDate(at).split("-").map(Number) as [number, number, number];
  return { day, month, year };
}

/** วันที่ตามเวลาไทย ไทยใช้ปี พ.ศ. อังกฤษและจีนตัวเต็มใช้ปี ค.ศ. */
export function formatDate(language: Language, at: Date): string {
  const { day, month, year } = parts(at);
  if (language === "th") return `${day} ${THAI_MONTHS[month - 1]} ${year + 543}`;
  if (language === "zh-Hant") return `${year}年${month}月${day}日`;
  return `${day} ${ENGLISH_MONTHS[month - 1]} ${year}`;
}

/** วันที่แล้วตามด้วยเวลา 24 ชั่วโมงของไทย */
export function formatDateTime(language: Language, at: Date): string {
  return `${formatDate(language, at)} ${timeFormat.format(at)}`;
}

export function moneyUnit(language: Language): string {
  if (language === "en") return "baht";
  if (language === "zh-Hant") return "泰銖";
  return "บาท";
}
