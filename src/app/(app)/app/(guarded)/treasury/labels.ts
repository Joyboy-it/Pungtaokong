import Decimal from "decimal.js";
import { sumMoney, toDb } from "@/lib/money";

export const ACCOUNT_TYPES = [
  { value: "cash", label: "เงินสด", hint: "เงินที่ถือไว้ เช่น เงินสดย่อย" },
  { value: "bank", label: "ธนาคาร", hint: "บัญชีเงินฝากธนาคาร" },
] as const;

export function accountTypeLabel(type: "cash" | "bank"): string {
  return type === "bank" ? "ธนาคาร" : "เงินสด";
}

/** ยอดรวมของบรรทัดยอดยกมา (ข้อความ numeric 2 ตำแหน่ง) */
export function openingTotal(lines: { amount: string }[]): string {
  return toDb(sumMoney(lines.map((l) => new Decimal(l.amount))));
}

export const GENERAL_FUND = "เงินทั่วไป";
export const OPENING_RECORD_LABEL = "ยอดยกมา";
