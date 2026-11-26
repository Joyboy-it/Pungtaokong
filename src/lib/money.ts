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
