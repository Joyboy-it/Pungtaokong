import { bangkokDate } from "@/lib/time";
import { ExpenseError } from "./errors";

/** ตรวจว่าเป็นวันที่ YYYY-MM-DD ที่มีอยู่จริง (ไม่ตรวจว่าอยู่ในอนาคตหรือไม่) */
export function parseDay(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ExpenseError("DATE_INVALID", "Not a valid date (expected YYYY-MM-DD)");
  }
  return value;
}

/** วันที่ที่ไม่เป็นอนาคต (ตามเวลาไทย) */
export function parsePastOrToday(value: string): string {
  const day = parseDay(value);
  if (day > bangkokDate(new Date())) throw new ExpenseError("DATE_FUTURE", "The date cannot be in the future");
  return day;
}

/** จำนวนวันจาก earlier ถึง later (later - earlier) */
export function dayDiff(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00.000Z`) - Date.parse(`${earlier}T00:00:00.000Z`)) / 86_400_000);
}

export const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

/** ย้อนหลัง = วันเกิดค่าใช้จ่ายห่างจากวันสร้างร่าง (ตามเวลาไทย) เกิน 7 วัน (7 วันพอดีไม่ใช่) */
export function isBackdated(expenseDate: string, createdAt: Date): boolean {
  return dayDiff(bangkokDate(createdAt), expenseDate) > 7;
}
