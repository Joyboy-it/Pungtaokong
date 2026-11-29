import type Decimal from "decimal.js";
import { MoneyError, formatThb, parseMoney, parseQuantity } from "@/lib/money";

const GROUPED_AMOUNT = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;
/** numeric(18,2) เก็บได้ไม่เกิน 16 หลักก่อนจุดทศนิยม */
const MAX_INTEGER_DIGITS = 16;

/**
 * แปลงข้อความที่ผู้ใช้พิมพ์เป็นจำนวนเงิน (ตัวแปลงเดียวกับตอนบันทึก)
 * ตัดคอมมาก็ต่อเมื่อคั่นหลักพันถูกต้อง ("1,5" ไม่ถูกตีเป็น 15.00) ไม่ถูกรูปแบบ = null
 */
export function parseMoneyInput(input: string): Decimal | null {
  const text = input.trim();
  const plain = GROUPED_AMOUNT.test(text) ? text.replaceAll(",", "") : text;
  try {
    const value = parseMoney(plain);
    return value.trunc().toFixed(0).length <= MAX_INTEGER_DIGITS ? value : null;
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

/** จัดรูปแบบ 12,500.50 ถ้าถูกรูปแบบ ไม่ถูกรูปแบบคงตามที่พิมพ์ (ไม่แก้ค่าเงียบ ๆ) */
export function formatMoneyInput(input: string): string {
  const value = parseMoneyInput(input);
  return value === null ? input : formatThb(value);
}

/** แปลงข้อความจำนวนที่ผู้ใช้พิมพ์ (ตัวแปลงเดียวกับตอนบันทึก) ไม่ถูกรูปแบบ = null */
export function parseQuantityInput(input: string): Decimal | null {
  try {
    return parseQuantity(input.trim());
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}
