import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import { ledger } from "@/modules/ledger";
import type { AccountType } from "@/modules/ledger";

const SYSTEM_ACCOUNTS: { key: string; type: AccountType; name: string }[] = [
  { key: "CASH", type: "asset", name: "เงินสด" },
  { key: "BANK", type: "asset", name: "เงินฝากธนาคาร" },
  { key: "OPENING_BALANCE_EQUITY", type: "equity", name: "ยอดยกมา" },
  { key: "AUCTION_RECEIVABLE", type: "asset", name: "ลูกหนี้ประมูล" },
  { key: "AUCTION_REVENUE", type: "revenue", name: "รายได้จากการประมูล" },
  { key: "DONATION_REVENUE", type: "revenue", name: "รายได้จากการบริจาค" },
  { key: "MEMBER_CODE_REVENUE", type: "revenue", name: "รายได้จากการจำหน่ายรหัสสมาชิก" },
  { key: "BAD_DEBT_EXPENSE", type: "expense", name: "หนี้สูญ" },
];

/** ให้มีบัญชี CASH / BANK / OPENING_BALANCE_EQUITY ใน transaction ของเทส (สร้างให้ถ้ายังไม่มี และย้อนกลับพร้อมเทส) */
export async function ensureSystemChart(tx: Tx): Promise<void> {
  for (const account of SYSTEM_ACCOUNTS) {
    if (await ledger.findAccount(tx, account.key)) continue;
    await ledger.createAccount(
      tx,
      { key: account.key, code: `T${randomUUID().slice(0, 8)}`, name: account.name, type: account.type },
      randomUUID(),
    );
  }
}
