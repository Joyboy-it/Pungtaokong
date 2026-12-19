import Decimal from "decimal.js";
import { sumMoney, toDb } from "@/lib/money";
import { parseMoneyInput } from "@/ui/money-input";
import { addDays } from "../dates";
import { DAY } from "../labels";

export type Settlement = "cash" | "installment";

/** ค่าเริ่มต้นวันครบกำหนด = วันประมูล + 14 วัน (ตรงกับฝั่งเซิร์ฟเวอร์) */
export const DEFAULT_DUE_DAYS = 14;

/** หนึ่งบรรทัดในบิล `key` ใช้แยกบรรทัดที่เป็นสินค้าเดียวกัน (กดซ้ำได้หลายบรรทัด) */
export type Row = { key: string; productId: string; name: string; location: string | null; price: string; quantity: string; note: string };

export type SaleForm = {
  /** วันที่ประมูล (YYYY-MM-DD) เก็บที่ยอดขายตอนสร้างร่าง */
  heldOn: string;
  bidderId: string;
  rows: Row[];
  settlement: Settlement;
  cashAccountId: string;
  dueOn: string;
  note: string;
};

export type RowProblems = { product?: string; price?: string; quantity?: string };
export type Problems = {
  heldOn?: string;
  bidder?: string;
  items?: string;
  rows?: Record<string, RowProblems>;
  account?: string;
  dueOn?: string;
};

/** ตรงกับ `saveSaleAction` (ไม่รวม id) */
export type SalePatch = {
  items?: { productId: string; price: string; quantity: number; note?: string }[];
  dueOn?: string;
  note?: string;
  settlement?: Settlement;
  cashAccountId?: string | null;
};

/** ฟอร์มเปล่าที่เริ่มจากวันที่ให้มา วันครบกำหนดตามวันนั้น */
export const blankForm = (heldOn: string): SaleForm => ({
  heldOn,
  bidderId: "",
  rows: [],
  settlement: "installment",
  cashAccountId: "",
  dueOn: DAY.test(heldOn) ? addDays(heldOn, DEFAULT_DUE_DAYS) : "",
  note: "",
});

const isQuantity = (text: string): boolean => /^\d+$/.test(text.trim()) && Number(text) >= 1;

/** ยอดบรรทัด = ราคา × จำนวน ถ้ากรอกยังไม่ถูกเป็น null (อนุญาตราคา 0 สำหรับของแถม) */
export function rowAmount(row: Row): Decimal | null {
  const price = parseMoneyInput(row.price);
  if (!price || price.lt(0) || !isQuantity(row.quantity)) return null;
  return price.mul(Number(row.quantity));
}

/** ยอดรวมของบรรทัดที่กรอกถูกแล้วเท่านั้น */
export function billTotal(rows: Row[]): Decimal {
  return sumMoney(rows.flatMap((row) => {
    const amount = rowAmount(row);
    return amount ? [amount] : [];
  }));
}

/** สร้างร่างได้เมื่อมีผู้ประมูลและวันที่ประมูลที่เป็นวันนี้หรือก่อนหน้า */
export const canCreate = (form: SaleForm, today: string): boolean => form.bidderId !== "" && DAY.test(form.heldOn) && form.heldOn <= today;

function rowProblems(row: Row): RowProblems {
  const problems: RowProblems = {};
  const value = parseMoneyInput(row.price);
  if (row.productId === "") problems.product = "กรุณาเลือกสินค้า";
  if (row.price.trim() === "") problems.price = "กรุณากรอกราคา";
  else if (value === null) problems.price = "ราคาไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 12,500.00 หรือ 0";
  else if (value.lt(0)) problems.price = "ราคาต้องไม่ติดลบ";
  if (!isQuantity(row.quantity)) problems.quantity = "กรุณากรอกจำนวนอย่างน้อย 1";
  return problems;
}

const dueProblem = (dueOn: string, heldOn: string): string | undefined => {
  if (!DAY.test(dueOn)) return "กรุณาเลือกวันครบกำหนดชำระ";
  if (DAY.test(heldOn) && dueOn < heldOn) return "วันครบกำหนดต้องไม่ก่อนวันที่ประมูล";
  return undefined;
};

/** ตรวจก่อนส่งตรวจสอบ `locked` = สร้างร่างแล้ว วันที่ประมูลกับผู้ประมูลเปลี่ยนไม่ได้จึงไม่ต้องตรวจ */
export function validateSale(form: SaleForm, context: { today: string; locked: boolean }): Problems {
  const problems: Problems = {};
  if (!context.locked) {
    if (!DAY.test(form.heldOn)) problems.heldOn = "กรุณาเลือกวันที่ประมูล";
    else if (form.heldOn > context.today) problems.heldOn = "วันที่ประมูลต้องไม่เป็นวันในอนาคต";
    if (form.bidderId === "") problems.bidder = "กรุณาเลือกผู้ประมูล";
  }
  if (form.rows.length === 0) problems.items = "กรุณาเพิ่มอย่างน้อยหนึ่งรายการ";
  const rows: Record<string, RowProblems> = {};
  for (const row of form.rows) {
    const found = rowProblems(row);
    if (found.product || found.price || found.quantity) rows[row.key] = found;
  }
  if (Object.keys(rows).length > 0) problems.rows = rows;
  else if (form.rows.length > 0 && billTotal(form.rows).lte(0)) {
    problems.items = "ยอดรวมทั้งบิลต้องมากกว่า 0 บาท (ของแถมราคา 0 บาทใช้ได้เมื่อมีรายการที่มีราคาในบิลเดียวกัน)";
  }
  if (form.settlement === "cash" && form.cashAccountId === "") problems.account = "กรุณาเลือกบัญชีเงินสด";
  const due = dueProblem(form.dueOn, form.heldOn);
  if (due) problems.dueOn = due;
  return problems;
}

function itemsOf(rows: Row[]): NonNullable<SalePatch["items"]> {
  return rows.map((row) => ({
    productId: row.productId,
    price: toDb(parseMoneyInput(row.price) as Decimal),
    quantity: Number(row.quantity),
    ...(row.note.trim() ? { note: row.note.trim() } : {}),
  }));
}

/** ข้อมูลทั้งหมดตอนส่งตรวจสอบ เรียกหลัง `validateSale` ผ่านแล้วเท่านั้น */
export function fullPatch(form: SaleForm): SalePatch {
  return {
    items: itemsOf(form.rows),
    settlement: form.settlement,
    ...(form.settlement === "cash" ? { cashAccountId: form.cashAccountId } : {}),
    dueOn: form.dueOn,
    note: form.note.trim(),
  };
}

/** บันทึกอัตโนมัติ: ไม่มีรายการที่กรอกถูกครบทุกบรรทัด = null ส่วนที่ยังไม่ถูกจะไม่ถูกส่งไป */
export function autosavePatch(form: SaleForm): SalePatch | null {
  if (form.rows.length === 0 || form.rows.some((row) => rowAmount(row) === null || row.productId === "")) return null;
  const patch: SalePatch = { items: itemsOf(form.rows), note: form.note.trim() };
  if (form.settlement === "installment") patch.settlement = "installment";
  else if (form.cashAccountId !== "") {
    patch.settlement = "cash";
    patch.cashAccountId = form.cashAccountId;
  }
  if (dueProblem(form.dueOn, form.heldOn) === undefined) patch.dueOn = form.dueOn;
  return patch;
}
