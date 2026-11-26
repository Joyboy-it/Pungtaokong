import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { approval } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { documents } from "@/modules/documents";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { settings } from "@/modules/settings";
import { treasury } from "@/modules/treasury";
import { parseDay, parsePastOrToday, toDay, dayDiff } from "./days";
import { ExpenseError } from "./errors";
import { totalOf } from "./read";
import type { ExpenseDbRow } from "./read";
import { RECORD_TYPE } from "./types";
import type { ExpenseWarning, PaymentInput } from "./types";

const METHODS = ["cash", "transfer", "cheque"] as const;

/** ตรวจข้อมูลการจ่ายทั้งหมดก่อนเขียนอะไร ลำดับ: ครบถ้วน → วันที่ → บัญชี → หลักฐาน */
async function checkPayment(tx: Tx, row: ExpenseDbRow, p: PaymentInput | undefined) {
  if (!p) throw new ExpenseError("INCOMPLETE", "Payment details are required", ["payment"]);
  if (!METHODS.includes(p.method)) throw new ExpenseError("INCOMPLETE", "Choose a payment method", ["method"]);
  const chequeNo = p.method === "cheque" ? (p.chequeNo?.trim() ?? "") : "";
  if (p.method === "cheque" && chequeNo === "") {
    throw new ExpenseError("INCOMPLETE", "A cheque number is required", ["chequeNo"]);
  }

  const paidOn = parsePastOrToday(p.paidOn);
  const chequeDate = p.method === "cheque" && p.chequeDate ? parseDay(p.chequeDate) : null;
  const expenseDate = toDay(row.expenseDate) as string;
  if (dayDiff(paidOn, expenseDate) < 0) {
    throw new ExpenseError("PAID_BEFORE_EXPENSE", "The payment date cannot be before the expense date");
  }

  const account = await treasury.getFinancialAccount(tx, p.financialAccountId);
  if (!account || !account.active) throw new ExpenseError("ACCOUNT_INVALID", "The financial account does not exist or is inactive");
  if (!account.openingAsOf || paidOn < account.openingAsOf) {
    throw new ExpenseError("PAID_BEFORE_OPENING", "The payment date is before the account's opening balance (or it has none)");
  }

  if (p.method !== "cash") {
    const proof = (await documents.list(tx, RECORD_TYPE, row.id)).some((d) => d.kind === "payment_proof");
    if (!proof) throw new ExpenseError("PAYMENT_PROOF_REQUIRED", "Attach payment proof for a transfer or cheque");
  }
  return { paidOn, chequeNo: chequeNo === "" ? null : chequeNo, chequeDate, account };
}

export async function pay(
  tx: Tx,
  by: Actor,
  row: ExpenseDbRow,
  state: { caseId: string },
  p: PaymentInput | undefined,
): Promise<{ status: Status; warnings: ExpenseWarning[] }> {
  const checked = await checkPayment(tx, row, p);
  const input = p as PaymentInput;

  const result = await approval.act(tx, { caseId: state.caseId, action: "post", actor: by });

  const total = totalOf(row);
  const warnings: ExpenseWarning[] = [];
  if (row.purposeId) {
    // คืนภาระผูกพันของรายการนี้ก่อน แล้วตรวจว่ายอดที่ใช้ได้ของวัตถุประสงค์ยังพอจริง (ล็อกแถววัตถุประสงค์)
    await treasury.release(tx, RECORD_TYPE, row.id, by.id);
    await treasury.assertCovers(tx, row.purposeId, toDb(total));
  } else {
    const general = await ledger.balanceOf(tx, {
      accountKey: checked.account.ledgerKey,
      financialAccountId: checked.account.id,
      purposeId: null,
    });
    if (general.lt(total)) warnings.push("ACCOUNT_BALANCE_LOW");
  }

  const [categories, accounts] = await Promise.all([
    settings.listCategories(tx, { kind: "expense" }),
    ledger.listAccounts(tx),
  ]);
  const accountIdOfCategory = new Map(categories.map((c) => [c.id, c.accountId]));
  const keyOfAccount = new Map(accounts.map((a) => [a.id, a.key]));
  const debits = new Map<string, Decimal[]>();
  for (const line of row.lines) {
    const key = keyOfAccount.get(accountIdOfCategory.get(line.categoryId) as string) as string;
    debits.set(key, [...(debits.get(key) ?? []), new Decimal(line.amount.toString())]);
  }

  const at = new Date();
  const issued = await numbering.next(tx, "EXP", at);
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: RECORD_TYPE,
      sourceId: row.id,
      occurredOn: checked.paidOn,
      memo: `${issued.number} ${row.payee ?? ""}`.trim(),
      lines: [
        ...[...debits].map(([accountKey, amounts]) => ({ accountKey, debit: toDb(sumMoney(amounts)) })),
        {
          accountKey: checked.account.ledgerKey,
          credit: toDb(total),
          financialAccountId: checked.account.id,
          ...(row.purposeId ? { purposeId: row.purposeId } : {}),
        },
      ],
    },
    by.id,
  );

  await tx.expense.update({
    where: { id: row.id },
    data: {
      paidOn: new Date(`${checked.paidOn}T00:00:00.000Z`),
      financialAccountId: checked.account.id,
      method: input.method,
      chequeNo: checked.chequeNo,
      chequeDate: checked.chequeDate ? new Date(`${checked.chequeDate}T00:00:00.000Z`) : null,
      docNumber: issued.number,
      journalEntryId: entryId,
      postedAt: at,
    },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "expense",
    entityId: row.id,
    action: "pay",
    after: {
      docNumber: issued.number,
      journalEntryId: entryId,
      paidOn: checked.paidOn,
      financialAccountId: checked.account.id,
      method: input.method,
      total: toDb(total),
    },
    approvalCaseId: state.caseId,
  });
  return { status: result.status, warnings };
}
