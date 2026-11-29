import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { treasury } from "@/modules/treasury";
import { ensureSystemChart } from "./chart";

export const FINANCE: Actor = { id: randomUUID(), roles: ["finance_admin"] };

/** สร้างบัญชีเงินสดใหม่ใน transaction ของเทส (ชื่อสุ่มไม่ซ้ำ) */
export async function newCashAccount(tx: Tx, type: "cash" | "bank" = "cash"): Promise<string> {
  const { id } = await treasury.createFinancialAccount(tx, FINANCE, {
    name: `บัญชีทดสอบ ${randomUUID().slice(0, 8)}`,
    type,
    ...(type === "bank" ? { bankName: "ธนาคารทดสอบ" } : {}),
  });
  return id;
}

/** บันทึกเงินเข้าบัญชีเงิน */
export async function putMoney(
  tx: Tx,
  o: { financialAccountId: string; amount: string; type?: "cash" | "bank"; occurredOn?: string },
): Promise<void> {
  await ensureSystemChart(tx);
  await ledger.postEntry(
    tx,
    {
      sourceType: "test",
      sourceId: randomUUID(),
      occurredOn: o.occurredOn ?? "2026-11-01",
      lines: [
        {
          accountKey: o.type === "bank" ? "BANK" : "CASH",
          debit: o.amount,
          financialAccountId: o.financialAccountId,
        },
        { accountKey: "OPENING_BALANCE_EQUITY", credit: o.amount },
      ],
    },
    randomUUID(),
  );
}
