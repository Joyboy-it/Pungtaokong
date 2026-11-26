import Decimal from "decimal.js";
import { MoneyError, formatThb, parseMoney, toDb } from "@/lib/money";
import type { LimitRow } from "@/modules/settings";

/** ค่าที่ผู้ใช้พิมพ์ในแต่ละช่วง ช่วงสุดท้ายไม่มีขีดบน (ช่อง maxAmount ถูกเมินเสมอ) */
export type LimitInput = { maxAmount: string; minTier: string; requiredApprovals: string };

export type LimitField = "maxAmount" | "minTier" | "requiredApprovals";

export type BuildLimitRowsResult =
  | { ok: true; rows: LimitRow[] }
  | { ok: false; index: number; field: LimitField; message: string };

const STEP = new Decimal("0.01");
/** numeric(18,2) เก็บได้ไม่เกิน 16 หลักก่อนจุดทศนิยม */
const MAX_AMOUNT = new Decimal("9999999999999999.99");
const MAX_COUNT = 9999;
const GROUPED_AMOUNT = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;
const WHOLE_NUMBER = /^\d{1,4}$/;

const AMOUNT_HELP = "กรอกจำนวนเงินเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 50,000.00";

/** ตัดคอมมาที่คั่นหลักพันก็ต่อเมื่อคั่นถูกต้อง (1,000.50) ไม่รับรูปแบบที่ไม่ชัดเจน */
export function parseAmount(input: string): Decimal | null {
  const text = input.trim();
  const plain = GROUPED_AMOUNT.test(text) ? text.replaceAll(",", "") : text;
  try {
    const value = parseMoney(plain);
    return value.lte(MAX_AMOUNT) ? value : null;
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

function parseCount(input: string): number | null {
  const text = input.trim();
  if (!WHOLE_NUMBER.test(text)) return null;
  const value = Number(text);
  return value <= MAX_COUNT ? value : null;
}

/**
 * แปลงค่าที่ผู้ใช้พิมพ์เป็นตารางวงเงินของโมดูล settings
 * ช่วงแรกเริ่มที่ 0.00 ช่วงถัดไปเริ่มที่ขีดบนก่อนหน้า + 0.01 ช่วงสุดท้ายไม่มีขีดบน
 * คืนปัญหาแรกที่พบตามลำดับช่วงและลำดับช่อง
 */
export function buildLimitRows(inputs: LimitInput[]): BuildLimitRowsResult {
  if (inputs.length === 0) {
    return { ok: false, index: 0, field: "maxAmount", message: "ต้องมีอย่างน้อยหนึ่งช่วง" };
  }

  const rows: LimitRow[] = [];
  let previousMax = new Decimal(0);

  for (const [index, input] of inputs.entries()) {
    const isLast = index === inputs.length - 1;
    let maxAmount: Decimal | null = null;

    if (!isLast) {
      const parsed = parseAmount(input.maxAmount);
      if (parsed === null) return { ok: false, index, field: "maxAmount", message: AMOUNT_HELP };
      if (!parsed.gt(previousMax)) {
        return {
          ok: false,
          index,
          field: "maxAmount",
          message: `ต้องมากกว่า ${formatThb(previousMax)} บาท เพื่อไม่ให้ช่วงทับกัน`,
        };
      }
      maxAmount = parsed;
    }

    const minTier = parseCount(input.minTier);
    if (minTier === null) {
      return { ok: false, index, field: "minTier", message: `กรอกจำนวนเต็มตั้งแต่ 0 ถึง ${MAX_COUNT}` };
    }
    const requiredApprovals = parseCount(input.requiredApprovals);
    if (requiredApprovals === null || requiredApprovals < 1) {
      return { ok: false, index, field: "requiredApprovals", message: `กรอกจำนวนเต็มตั้งแต่ 1 ถึง ${MAX_COUNT}` };
    }

    rows.push({
      minAmount: index === 0 ? "0.00" : toDb(previousMax.plus(STEP)),
      maxAmount: maxAmount === null ? null : toDb(maxAmount),
      minTier,
      requiredApprovals,
    });
    if (maxAmount !== null) previousMax = maxAmount;
  }

  return { ok: true, rows };
}

/** ค่า "ตั้งแต่" ของช่วงที่ index สำหรับแสดงผล (null ถ้าขีดบนช่วงก่อนหน้ายังกรอกไม่ถูก) */
export function rangeStart(inputs: LimitInput[], index: number): string | null {
  if (index === 0) return "0.00";
  const previous = parseAmount(inputs[index - 1]?.maxAmount ?? "");
  return previous === null ? null : formatThb(previous.plus(STEP));
}
