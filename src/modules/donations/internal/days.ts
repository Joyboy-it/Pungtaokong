import { DonationError } from "./errors";

export function parseDay(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new DonationError("DATE_INVALID", "Not a valid date (expected YYYY-MM-DD)");
  }
  return value;
}

export const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);
export const toDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function seasonOf(day: string): { key: string; label: string } {
  const [year, month] = day.split("-");
  const name = THAI_MONTHS[Number(month) - 1] ?? month;
  return { key: `${year}-${month}`, label: `${name} ${Number(year) + 543}` };
}
