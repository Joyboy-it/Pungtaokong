import Decimal from "decimal.js";
import { formatThb } from "@/lib/money";
import { formatThaiDate } from "@/lib/time";

/** "12500.5" → "12,500.50" (ข้อความเงินจากโมดูลเป็น numeric(18,2) เสมอ) */
export function money(text: string): string {
  return formatThb(new Decimal(text));
}

/** วันที่ YYYY-MM-DD → "26 พ.ย. 2569" (ปี พ.ศ.) */
export function thaiDay(day: string): string {
  return formatThaiDate(new Date(`${day}T12:00:00+07:00`));
}

const TIME = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false });

/** วันเวลา เช่น "26 พ.ย. 2569 14:05" (เวลาไทย ปี พ.ศ.) */
export function thaiDateTime(at: Date): string {
  return `${formatThaiDate(at)} ${TIME.format(at)}`;
}
