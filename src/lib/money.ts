import Decimal from "decimal.js";

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

/** แปลงสตริงจำนวนเงิน (ไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง) เป็น Decimal */
export function parseMoney(input: string): Decimal {
  if (typeof input !== "string") {
    throw new MoneyError("Money must be given as a string");
  }
  if (!MONEY_PATTERN.test(input)) {
    throw new MoneyError(`Invalid money amount: ${JSON.stringify(input)}`);
  }
  return new Decimal(input);
}

/** รูปแบบสำหรับเขียนลงฐานข้อมูล (numeric(18,2)) */
export function toDb(d: Decimal): string {
  return d.toFixed(2);
}

export function sumMoney(items: Decimal[]): Decimal {
  return items.reduce((total, item) => total.plus(item), new Decimal(0));
}

/** เช่น "1,234.50" */
export function formatThb(d: Decimal): string {
  const [whole, fraction] = d.toFixed(2).split(".");
  const sign = whole.startsWith("-") ? "-" : "";
  const digits = sign ? whole.slice(1) : whole;
  return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}

const QUANTITY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
/** numeric(18,2) เก็บได้ไม่เกิน 16 หลักก่อนจุดทศนิยม */
const MAX_AMOUNT_INTEGER_DIGITS = 16;

/** แปลงจำนวนของบรรทัด (มากกว่า 0 ทศนิยมไม่เกิน 3 ตำแหน่ง จำนวนเต็มไม่เกิน 9 หลัก) เป็น Decimal */
export function parseQuantity(input: string): Decimal {
  if (typeof input !== "string" || !QUANTITY_PATTERN.test(input)) {
    throw new MoneyError(`Invalid quantity: ${JSON.stringify(input)}`);
  }
  const value = new Decimal(input);
  if (value.lte(0)) throw new MoneyError("Quantity must be greater than zero");
  return value;
}

/** ยอดบรรทัด = จำนวน × ราคาต่อหน่วย ปัดเป็น 2 ตำแหน่งแบบ half-up (ตรงกับ round() ของ PostgreSQL สำหรับค่าบวก) */
export function lineAmount(quantity: Decimal, unitPrice: Decimal): Decimal {
  const amount = quantity.times(unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (amount.trunc().toFixed(0).length > MAX_AMOUNT_INTEGER_DIGITS) {
    throw new MoneyError("Line amount is too large");
  }
  return amount;
}

/** เช่น "2.5", "1", "0.125" (ตัดศูนย์ท้าย ไม่มีตัวคั่นหลักพัน) */
export function formatQuantity(quantity: Decimal): string {
  return quantity.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3).replace(/\.?0+$/, "");
}
