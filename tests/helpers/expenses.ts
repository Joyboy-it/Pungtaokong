import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";
import type { Tx } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { expenses } from "@/modules/expenses";
import type { ExpenseDraftInput, PaymentInput } from "@/modules/expenses";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { settings } from "@/modules/settings";
import { treasury } from "@/modules/treasury";
import { ensureSystemChart } from "./chart";
import { setTestLimits } from "./limits";
import { FINANCE, newCashAccount } from "./treasury";

export const actor = (roles: Actor["roles"], approverTier?: number): Actor => ({
  id: randomUUID(),
  roles,
  ...(approverTier === undefined ? {} : { approverTier }),
});
export const maker = () => actor(["maker"]);
export const checker = () => actor(["checker"]);
export const approver = (tier = 3) => actor(["approver"], tier);

export const today = () => bangkokDate(new Date());

/** วันที่ YYYY-MM-DD ที่ห่างจากวันนี้ (เวลาไทย) ไปข้างหลัง n วัน */
export function daysAgo(n: number, from: string = today()): string {
  const d = new Date(`${from}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export const pdf = (extra = randomUUID()) => new TextEncoder().encode(`%PDF-1.4\n${extra}`);

/** โฟลเดอร์เก็บไฟล์ชั่วคราวสำหรับไฟล์เทสทั้งไฟล์ (ไม่แตะ .env) */
export function tempDocumentStorage(): void {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "pungtaokong-exp-"));
    process.env.DOCUMENT_STORAGE_DIR = dir;
  });
  afterAll(async () => {
    delete process.env.DOCUMENT_STORAGE_DIR;
    await rm(dir, { recursive: true, force: true });
  });
}

const SYSADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };

export type World = {
  financialAccountId: string;
  bankAccountId: string;
  categoryId: string;
  secondCategoryId: string;
  categoryAccountKey: string;
  secondAccountKey: string;
  purposeId: string;
};

/** ให้ approval ขั้น review + approve ผ่านจนเป็น approved (ผู้อนุมัติระดับสูงใหม่ทุกครั้งจนครบจำนวน) */
export async function reviewAndApprove(act: (by: Actor, action: "review" | "approve") => Promise<{ status: string }>) {
  await act(checker(), "review");
  for (let i = 0; i < 3; i++) {
    if ((await act(approver(), "approve")).status === "approved") return;
  }
  throw new Error("record did not reach approved");
}

/**
 * โลกทดสอบ: วงเงินอนุมัติ ผังบัญชีระบบ หมวดรายจ่าย 2 หมวด บัญชีเงินสด บัญชีธนาคาร วัตถุประสงค์
 * และยอดยกมา (บัญชีเงินสด: เงินทั่วไป + วัตถุประสงค์) ที่ Post แล้ว ทั้งหมดอยู่ใน transaction ของเทส
 */
export async function world(tx: Tx, o: { general?: string; purpose?: string } = {}): Promise<World> {
  await setTestLimits(tx);
  await ensureSystemChart(tx);
  const tag = randomUUID().slice(0, 8);

  const categoryAccountKey = `EXPENSE_A_${tag}`.toUpperCase();
  const secondAccountKey = `EXPENSE_B_${tag}`.toUpperCase();
  await ledger.createAccount(tx, { key: categoryAccountKey, code: `5A${tag}`, name: `ค่าทดสอบ ก ${tag}`, type: "expense" }, SYSADMIN.id);
  await ledger.createAccount(tx, { key: secondAccountKey, code: `5B${tag}`, name: `ค่าทดสอบ ข ${tag}`, type: "expense" }, SYSADMIN.id);
  const categoryId = (await settings.createCategory(tx, SYSADMIN, { kind: "expense", name: `หมวด ก ${tag}`, accountKey: categoryAccountKey })).id;
  const secondCategoryId = (await settings.createCategory(tx, SYSADMIN, { kind: "expense", name: `หมวด ข ${tag}`, accountKey: secondAccountKey })).id;

  const financialAccountId = await newCashAccount(tx);
  const bankAccountId = await newCashAccount(tx, "bank");
  const purposeId = (await treasury.createPurpose(tx, FINANCE, { name: `โครงการ ${tag}` })).id;

  const opener = maker();
  for (const [accountId, lines] of [
    [financialAccountId, [{ purposeId: null, amount: o.general ?? "50000.00" }, { purposeId, amount: o.purpose ?? "40000.00" }]],
    [bankAccountId, [{ purposeId: null, amount: "10000.00" }]],
  ] as const) {
    const { id } = await treasury.openingBalances.createDraft(tx, opener, { financialAccountId: accountId });
    await treasury.openingBalances.saveDraft(tx, opener, id, { asOf: "2026-11-01", lines: [...lines] });
    await treasury.openingBalances.act(tx, opener, id, "submit");
    await reviewAndApprove((by, action) => treasury.openingBalances.act(tx, by, id, action));
    await treasury.openingBalances.act(tx, opener, id, "post");
  }

  return { financialAccountId, bankAccountId, categoryId, secondCategoryId, categoryAccountKey, secondAccountKey, purposeId };
}

export type NewExpense = Partial<ExpenseDraftInput> & { amount?: string; withFile?: boolean };

/** ร่างรายจ่ายที่กรอกครบ (1 บรรทัดหมวดแรก) พร้อมไฟล์ใบเสร็จ ยกเว้นสั่ง withFile: false */
export async function draftExpense(tx: Tx, by: Actor, w: World, o: NewExpense = {}): Promise<string> {
  const { amount = "1000.00", withFile = true, ...patch } = o;
  const { id } = await expenses.createDraft(tx, by);
  await expenses.saveDraft(tx, by, id, {
    payee: "ร้านวัสดุก่อสร้าง",
    vendorRef: `INV-${randomUUID().slice(0, 8)}`,
    expenseDate: today(),
    lines: [{ categoryId: w.categoryId, description: "ค่าของ", amount }],
    ...patch,
  });
  if (withFile) {
    await expenses.attachFile(tx, by, id, { kind: "receipt", file: { name: "ใบเสร็จ.pdf", bytes: pdf() } });
  }
  return id;
}

/** ร่าง → ส่งตรวจ → ตรวจ → อนุมัติ จนสถานะ approved */
export async function approvedExpense(tx: Tx, by: Actor, w: World, o: NewExpense = {}): Promise<string> {
  const id = await draftExpense(tx, by, w, o);
  await expenses.act(tx, by, id, "submit");
  await reviewAndApprove((a, action) => expenses.act(tx, a, id, action));
  return id;
}

export const cashPayment = (w: World): { payment: PaymentInput } => ({
  payment: { paidOn: today(), financialAccountId: w.financialAccountId, method: "cash" },
});
