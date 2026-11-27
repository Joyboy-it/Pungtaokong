import { bangkokDate } from "@/lib/time";
import { AuctionError } from "./errors";

/** ตรวจว่าเป็นวันที่ YYYY-MM-DD ที่มีอยู่จริง (ไม่ตรวจว่าอยู่ในอนาคตหรือไม่) */
export function parseDay(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AuctionError("DATE_INVALID", "Not a valid date (expected YYYY-MM-DD)");
  }
  return value;
}

/** วันที่ที่ไม่เป็นอนาคต (ตามเวลาไทย) */
export function parsePastOrToday(value: string): string {
  const day = parseDay(value);
  if (day > bangkokDate(new Date())) throw new AuctionError("DATE_FUTURE", "The date cannot be in the future");
  return day;
}

/** จำนวนวันจาก earlier ถึง later (later - earlier) */
export function dayDiff(later: string, earlier: string): number {
  return Math.round((Date.parse(`${later}T00:00:00.000Z`) - Date.parse(`${earlier}T00:00:00.000Z`)) / 86_400_000);
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

export const toDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
