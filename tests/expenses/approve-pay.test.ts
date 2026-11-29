import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { expenses } from "@/modules/expenses";
import { ledger } from "@/modules/ledger";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import {
  actor,
  approvedExpense,
  cashPayment,
  checker,
  daysAgo,
  draftExpense,
  maker,
  pdf,
  today,
  tempDocumentStorage,
  world,
} from "../helpers/expenses";
import { FINANCE, newCashAccount } from "../helpers/treasury";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

async function expectCode(promise: Promise<unknown>, code: string, name = "ExpenseError") {
  await expect(promise).rejects.toMatchObject({ name, code });
}

async function postedEntry(tx: Tx, expenseId: string) {
  const row = await tx.expense.findUniqueOrThrow({ where: { id: expenseId } });
  return tx.journalEntry.findUniqueOrThrow({
    where: { id: row.journalEntryId as string },
    include: { lines: { include: { account: true } } },
  });
}

describe("expense approval", () => {
  it("the maker cannot review their own expense, and the reviewer cannot reject it after passing it, but can pay their own", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const everything = actor(["maker", "checker", "approver", "finance_admin"], 3);

      const own = await draftExpense(tx, everything, w);
      await expenses.act(tx, everything, own, "submit");
      await expectCode(expenses.act(tx, everything, own, "review"), "SAME_AS_MAKER", "ApprovalError");
      expect((await expenses.act(tx, checker(), own, "review")).status).toBe("approved");
      expect((await expenses.act(tx, everything, own, "pay", cashPayment(w))).status).toBe("posted");

      const otherMaker = maker();
      const others = await draftExpense(tx, otherMaker, w);
      await expenses.act(tx, otherMaker, others, "submit");
      expect((await expenses.act(tx, everything, others, "review")).status).toBe("approved");
      await expectCode(expenses.act(tx, everything, others, "reject", { reason: "ไม่ควรจ่าย" }), "SAME_AS_REVIEWER", "ApprovalError");
    });
  });

  it("approve does not move money, even when the amount is larger than the account", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const balance = async () =>
        (await treasury.listFinancialAccounts(tx, FINANCE)).find((account) => account.id === w.financialAccountId)?.balance;
      expect(await balance()).toBe("50000.00");
      await approvedExpense(tx, maker(), w, { amount: "60000.00" });
      expect(await balance()).toBe("50000.00");
    });
  });

  it("reject from approved needs a reason and then the expense cannot be paid", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, { amount: "12500.00" });
      const otherChecker = checker();
      await expectCode(expenses.act(tx, otherChecker, id, "reject"), "REASON_REQUIRED", "ApprovalError");
      expect((await expenses.act(tx, otherChecker, id, "reject", { reason: "ผู้ขายยกเลิกการขาย" })).status).toBe("rejected");
      await expectCode(expenses.act(tx, owner, id, "pay", cashPayment(w)), "ILLEGAL_TRANSITION", "ApprovalError");
    });
  });

  it("reject while pending review or approval needs no commitment and sendBack keeps the draft editable", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "submit");
      await expenses.act(tx, checker(), id, "sendBack", { reason: "ขอใบเสร็จตัวจริง" });
      const detail = await expenses.get(tx, owner, id);
      expect(detail).toMatchObject({ status: "draft", round: 2 });
      expect(detail.history.map((h) => [h.round, h.action, h.reason])).toEqual([
        [1, "submit", null],
        [1, "sendBack", "ขอใบเสร็จตัวจริง"],
      ]);
      await expenses.saveDraft(tx, owner, id, { description: "แก้ไขแล้ว" });
      await expenses.act(tx, owner, id, "submit");
      expect((await expenses.act(tx, checker(), id, "reject", { reason: "ไม่อนุมัติ" })).status).toBe("rejected");
    });
  });
});

describe("expense payment", () => {
  it("pay posts Dr category accounts and Cr CASH with financialAccountId, issues EXP-YYYY-NNNN, journal date = paidOn", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, {
        expenseDate: daysAgo(3),
        lines: [
          { categoryId: w.categoryId, description: "ก", amount: "600.00" },
          { categoryId: w.secondCategoryId, description: "ข", amount: "400.00" },
        ],
      });
      const paidOn = daysAgo(1);
      const result = await expenses.act(tx, owner, id, "pay", {
        payment: { paidOn, financialAccountId: w.financialAccountId, method: "cash" },
      });
      expect(result).toEqual({ status: "posted", warnings: [] });

      const entry = await postedEntry(tx, id);
      expect(entry.sourceType).toBe("expense");
      expect(entry.sourceId).toBe(id);
      expect(entry.occurredOn.toISOString().slice(0, 10)).toBe(paidOn);
      const debit = (key: string) => entry.lines.find((l) => l.account.key === key && Number(l.debit) > 0);
      expect(debit(w.categoryAccountKey)?.debit.toFixed(2)).toBe("600.00");
      expect(debit(w.secondAccountKey)?.debit.toFixed(2)).toBe("400.00");
      const credit = entry.lines.find((l) => Number(l.credit) > 0);
      expect(credit).toMatchObject({ financialAccountId: w.financialAccountId });
      expect(credit?.account.key).toBe("CASH");
      expect(credit?.credit.toFixed(2)).toBe("1000.00");

      const detail = await expenses.get(tx, owner, id);
      expect(detail.docNumber).toMatch(/^EXP-\d{4}-\d{4}$/);
      expect(detail.payment).toMatchObject({ paidOn, financialAccountId: w.financialAccountId, method: "cash", journalEntryId: entry.id });
      const account = (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === w.financialAccountId);
      expect(account?.balance).toBe("49000.00");
    });
  });

  it("an expense with two lines of the same category posts one debit line per account", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, {
        lines: [
          { categoryId: w.categoryId, description: "ก", amount: "100.10" },
          { categoryId: w.categoryId, description: "ข", amount: "200.20" },
        ],
      });
      await expenses.act(tx, owner, id, "pay", cashPayment(w));
      const entry = await postedEntry(tx, id);
      const debits = entry.lines.filter((l) => Number(l.debit) > 0);
      expect(debits).toHaveLength(1);
      expect(debits[0]?.debit.toFixed(2)).toBe("300.30");
    });
  });

  it("pay uses the CASH or BANK ledger key by the type of the financial account", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, { amount: "500.00" });
      await expenses.attachFile(tx, owner, id, { kind: "payment_proof", file: { name: "สลิป.pdf", bytes: pdf() } });
      await expenses.act(tx, owner, id, "pay", {
        payment: { paidOn: today(), financialAccountId: w.bankAccountId, method: "transfer" },
      });
      const credit = (await postedEntry(tx, id)).lines.find((l) => Number(l.credit) > 0);
      expect(credit?.account.key).toBe("BANK");
      expect(credit?.financialAccountId).toBe(w.bankAccountId);
    });
  });

  it("pay by transfer without payment_proof is PAYMENT_PROOF_REQUIRED, cash does not need it", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      const transfer = { payment: { paidOn: today(), financialAccountId: w.bankAccountId, method: "transfer" as const } };
      await expectCode(expenses.act(tx, owner, id, "pay", transfer), "PAYMENT_PROOF_REQUIRED");
      await expectCode(
        expenses.act(tx, owner, id, "pay", { payment: { ...transfer.payment, method: "cheque", chequeNo: "123456" } }),
        "PAYMENT_PROOF_REQUIRED",
      );
      expect((await expenses.act(tx, owner, id, "pay", cashPayment(w))).status).toBe("posted");
    });
  });

  it("a cheque needs chequeNo and records the cheque fields", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      await expenses.attachFile(tx, owner, id, { kind: "payment_proof", file: { name: "เช็ค.pdf", bytes: pdf() } });
      const base = { paidOn: today(), financialAccountId: w.bankAccountId, method: "cheque" as const };
      const error = await expenses.act(tx, owner, id, "pay", { payment: base }).catch((e: unknown) => e);
      expect(error).toMatchObject({ name: "ExpenseError", code: "INCOMPLETE" });
      expect((error as { fields: string[] }).fields).toEqual(["chequeNo"]);
      await expenses.act(tx, owner, id, "pay", { payment: { ...base, chequeNo: "0012345", chequeDate: daysAgo(2) } });
      expect((await expenses.get(tx, owner, id)).payment).toMatchObject({ method: "cheque", chequeNo: "0012345", chequeDate: daysAgo(2) });
    });
  });

  it("paidOn before expenseDate, in the future, before openingAsOf, or with no opening balance are rejected", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();

      const recent = await approvedExpense(tx, owner, w, { expenseDate: daysAgo(2) });
      await expectCode(
        expenses.act(tx, owner, recent, "pay", { payment: { paidOn: daysAgo(3), financialAccountId: w.financialAccountId, method: "cash" } }),
        "PAID_BEFORE_EXPENSE",
      );
      await expectCode(
        expenses.act(tx, owner, recent, "pay", { payment: { paidOn: "2099-01-01", financialAccountId: w.financialAccountId, method: "cash" } }),
        "DATE_FUTURE",
      );
      await expectCode(
        expenses.act(tx, owner, recent, "pay", { payment: { paidOn: "nope", financialAccountId: w.financialAccountId, method: "cash" } }),
        "DATE_INVALID",
      );

      const old = await approvedExpense(tx, owner, w, { expenseDate: "2026-10-20", backdatedReason: "บันทึกย้อนหลัง" });
      await expectCode(
        expenses.act(tx, owner, old, "pay", { payment: { paidOn: "2026-10-25", financialAccountId: w.financialAccountId, method: "cash" } }),
        "PAID_BEFORE_OPENING",
      );

      const noOpening = await newCashAccount(tx);
      await expectCode(
        expenses.act(tx, owner, recent, "pay", { payment: { paidOn: today(), financialAccountId: noOpening, method: "cash" } }),
        "PAID_BEFORE_OPENING",
      );
      expect((await expenses.act(tx, owner, recent, "pay", cashPayment(w))).status).toBe("posted");
    });
  });

  it("an unknown or deactivated financial account is ACCOUNT_INVALID", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      const closed = await newCashAccount(tx);
      await treasury.deactivateFinancialAccount(tx, FINANCE, closed, "เลิกใช้");
      for (const financialAccountId of [closed, randomUUID()]) {
        await expectCode(
          expenses.act(tx, owner, id, "pay", { payment: { paidOn: today(), financialAccountId, method: "cash" } }),
          "ACCOUNT_INVALID",
        );
      }
    });
  });

  it("pay needs the payment input, record.post, and the approved status", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      const noInput = await expenses.act(tx, owner, id, "pay").catch((e: unknown) => e);
      expect(noInput).toMatchObject({ name: "ExpenseError", code: "INCOMPLETE" });
      await expectCode(expenses.act(tx, checker(), id, "pay", cashPayment(w)), "NOT_PERMITTED", "ApprovalError");

      const pending = await draftExpense(tx, owner, w);
      await expenses.act(tx, owner, pending, "submit");
      await expectCode(expenses.act(tx, owner, pending, "pay", cashPayment(w)), "ILLEGAL_TRANSITION", "ApprovalError");
    });
  });

  it("paying twice is refused", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "pay", cashPayment(w));
      await expectCode(expenses.act(tx, owner, id, "pay", cashPayment(w)), "ILLEGAL_TRANSITION", "ApprovalError");
    });
  });

  it("pay still posts with a warning when other spending has left the account short", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, { amount: "30000.00" });
      await ledger.postEntry(
        tx,
        {
          sourceType: "test",
          sourceId: randomUUID(),
          occurredOn: today(),
          lines: [
            { accountKey: "OPENING_BALANCE_EQUITY", debit: "25000.00" },
            { accountKey: "CASH", credit: "25000.00", financialAccountId: w.financialAccountId },
          ],
        },
        randomUUID(),
      );
      const result = await expenses.act(tx, owner, id, "pay", cashPayment(w));
      expect(result).toEqual({ status: "posted", warnings: ["ACCOUNT_BALANCE_LOW"] });
    });
  });

  it("pay with a general-fund account lower than the total posts and returns ACCOUNT_BALANCE_LOW", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, { amount: "60000.00" });
      const result = await expenses.act(tx, owner, id, "pay", cashPayment(w));
      expect(result).toEqual({ status: "posted", warnings: ["ACCOUNT_BALANCE_LOW"] });
      const account = (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === w.financialAccountId);
      expect(account?.balance).toBe("-10000.00");
    });
  });

  it("nobody else can attach payment proof to an approved expense except a record.post holder who can see it", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      const proof = { kind: "payment_proof" as const, file: { name: "p.pdf", bytes: pdf() } };
      await expectCode(expenses.attachFile(tx, maker(), id, proof), "NOT_FOUND");
      await expectCode(expenses.attachFile(tx, checker(), id, proof), "FORBIDDEN");
      await expenses.attachFile(tx, FINANCE, id, proof);
      await expenses.attachFile(tx, owner, id, { ...proof, file: { name: "q.pdf", bytes: pdf() } });
      await expectCode(
        expenses.attachFile(tx, owner, id, { kind: "receipt", file: { name: "r.pdf", bytes: pdf() } }),
        "NOT_DRAFT",
      );
    });
  });

  it("a finance_admin can pay another maker's approved expense", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const id = await approvedExpense(tx, maker(), w);
      expect((await expenses.act(tx, FINANCE, id, "pay", cashPayment(w))).status).toBe("posted");
    });
  });
});