import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";

export type BalanceFilter = {
  accountKey?: string;
  financialAccountId?: string;
  /** null = เงินทั่วไป (ไม่ระบุวัตถุประสงค์), undefined = ไม่กรอง */
  purposeId?: string | null;
  /** นับถึงวันที่นี้ (YYYY-MM-DD) */
  asOf?: string;
};

/** เดบิต − เครดิต ตามตัวกรอง */
export async function balanceOf(tx: Tx, f: BalanceFilter): Promise<Decimal> {
  const total = await tx.journalLine.aggregate({
    _sum: { debit: true, credit: true },
    where: {
      account: f.accountKey ? { key: f.accountKey } : undefined,
      financialAccountId: f.financialAccountId,
      purposeId: f.purposeId,
      entry: f.asOf ? { occurredOn: { lte: new Date(`${f.asOf}T00:00:00.000Z`) } } : undefined,
    },
  });
  const debit = new Decimal(total._sum.debit?.toString() ?? "0");
  const credit = new Decimal(total._sum.credit?.toString() ?? "0");
  return debit.minus(credit);
}
