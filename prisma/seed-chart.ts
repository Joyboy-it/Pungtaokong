/**
 * ข้อมูลทดสอบ: ผังบัญชีตั้งต้นและหมวดรายจ่ายตัวอย่างจาก DOC.MD ข้อ 3.1
 * รอนักบัญชียืนยันก่อนใช้จริง ห้ามนำไปใช้กับข้อมูลจริงของมูลนิธิ
 * รันซ้ำได้ (ตรวจ key / ชื่อหมวดก่อนสร้าง)
 */
import type { Tx } from "../src/lib/db";
import type { Actor } from "../src/modules/identity";
import { ledger } from "../src/modules/ledger";
import type { AccountType } from "../src/modules/ledger";
import { settings } from "../src/modules/settings";

/** ผู้ทำรายการแทนระบบสำหรับ seed ใช้ลงใน audit log */
export const SEED_ACTOR = "00000000-0000-4000-8000-000000000001";

const seedActor: Actor = { id: SEED_ACTOR, roles: ["system_admin"] };

type SeedAccount = { key: string; code: string; name: string; type: AccountType };

export const SEED_ACCOUNTS: SeedAccount[] = [
  { key: "CASH", code: "1010", name: "เงินสด", type: "asset" },
  { key: "BANK", code: "1020", name: "เงินฝากธนาคาร", type: "asset" },
  { key: "AUCTION_RECEIVABLE", code: "1100", name: "ลูกหนี้ประมูล", type: "asset" },
  { key: "OPENING_BALANCE_EQUITY", code: "3010", name: "ยอดยกมา", type: "equity" },
  { key: "AUCTION_REVENUE", code: "4010", name: "รายได้จากการประมูล", type: "revenue" },
  { key: "DONATION_REVENUE", code: "4020", name: "รายได้เงินบริจาค", type: "revenue" },
  { key: "MEMBER_CODE_REVENUE", code: "4030", name: "รายได้จำหน่ายรหัสสมาชิก", type: "revenue" },
  { key: "EXPENSE_OFFICE", code: "5010", name: "ค่าใช้จ่ายสำนักงาน", type: "expense" },
  { key: "EXPENSE_UTILITIES", code: "5020", name: "ค่าสาธารณูปโภค", type: "expense" },
  { key: "EXPENSE_TRAVEL", code: "5030", name: "ค่าเดินทาง", type: "expense" },
  { key: "EXPENSE_HOSPITALITY", code: "5040", name: "ค่าอาหารและรับรอง", type: "expense" },
  { key: "EXPENSE_SERVICES", code: "5050", name: "ค่าจ้างและบริการ", type: "expense" },
  { key: "EXPENSE_MAINTENANCE", code: "5060", name: "ค่าซ่อมบำรุง", type: "expense" },
  { key: "EXPENSE_EVENTS", code: "5070", name: "ค่าใช้จ่ายกิจกรรม", type: "expense" },
  { key: "EXPENSE_PUBLIC_BENEFIT", code: "5080", name: "ค่าใช้จ่ายเพื่อสาธารณประโยชน์", type: "expense" },
  { key: "EXPENSE_ADMIN", code: "5090", name: "ค่าใช้จ่ายบริหาร", type: "expense" },
  { key: "EXPENSE_OTHER", code: "5100", name: "รายจ่ายอื่น ๆ", type: "expense" },
  { key: "BAD_DEBT_EXPENSE", code: "5900", name: "หนี้สูญ", type: "expense" },
];

export const SEED_EXPENSE_CATEGORIES: { name: string; accountKey: string }[] = [
  { name: "ค่าใช้จ่ายสำนักงาน", accountKey: "EXPENSE_OFFICE" },
  { name: "ค่าสาธารณูปโภค", accountKey: "EXPENSE_UTILITIES" },
  { name: "ค่าเดินทาง", accountKey: "EXPENSE_TRAVEL" },
  { name: "ค่าอาหารและรับรอง", accountKey: "EXPENSE_HOSPITALITY" },
  { name: "ค่าจ้างและบริการ", accountKey: "EXPENSE_SERVICES" },
  { name: "ค่าซ่อมบำรุง", accountKey: "EXPENSE_MAINTENANCE" },
  { name: "ค่าใช้จ่ายกิจกรรม", accountKey: "EXPENSE_EVENTS" },
  { name: "ค่าใช้จ่ายเพื่อสาธารณประโยชน์", accountKey: "EXPENSE_PUBLIC_BENEFIT" },
  { name: "ค่าใช้จ่ายบริหาร", accountKey: "EXPENSE_ADMIN" },
  { name: "รายจ่ายอื่น ๆ", accountKey: "EXPENSE_OTHER" },
];

export async function seedChart(tx: Tx): Promise<void> {
  for (const account of SEED_ACCOUNTS) {
    if (await ledger.findAccount(tx, account.key)) continue;
    await ledger.createAccount(tx, account, SEED_ACTOR);
  }

  const existing = await settings.listCategories(tx, { kind: "expense" });
  for (const category of SEED_EXPENSE_CATEGORIES) {
    if (existing.some((row) => row.name === category.name && row.parentId === null)) continue;
    await settings.createCategory(tx, seedActor, { kind: "expense", ...category });
  }
}
