import { afterAll, describe, expect, it } from "vitest";
import { expenses } from "@/modules/expenses";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import {
  approvedExpense,
  approver,
  cashPayment,
  checker,
  draftExpense,
  maker,
  reviewAndApprove,
  today,
  tempDocumentStorage,
  world,
} from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

async function expectCode(promise: Promise<unknown>, code: string, name = "ExpenseError") {
  await expect(promise).rejects.toMatchObject({ name, code });
}

describe("expense reversal", () => {
  it("requestReversal before Post is NOT_POSTED", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w);
      await expectCode(expenses.requestReversal(tx, owner, id, "ผิด"), "NOT_POSTED");
    });
  });

  it("reversal full flow restores the purpose balance and a second request gets ALREADY_REVERSED", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await approvedExpense(tx, owner, w, { purposeId: w.purposeId, amount: "12500.00" });
      await expenses.act(tx, owner, id, "pay", cashPayment(w));
      const figures = async () => (await treasury.listPurposes(tx, FINANCE)).find((p) => p.id === w.purposeId);
      expect(await figures()).toMatchObject({ balance: "27500.00", available: "27500.00" });

      const { reversalId } = await expenses.requestReversal(tx, owner, id, "จ่ายผิดโครงการ");
      expect((await expenses.get(tx, owner, id)).reversal).toMatchObject({ id: reversalId, status: "pending_review", reason: "จ่ายผิดโครงการ" });
      await reversals.act(tx, checker(), reversalId, "review");
      await reversals.act(tx, approver(), reversalId, "approve");
      await reversals.act(tx, owner, reversalId, "post");

      expect(await figures()).toMatchObject({ balance: "40000.00", committed: "0.00", available: "40000.00" });
      const detail = await expenses.get(tx, owner, id);
      expect(detail.reversal).toMatchObject({ status: "posted" });
      expect(detail.reversal?.docNumber).toMatch(/^REV-\d{4}-\d{4}$/);
      await expectCode(expenses.requestReversal(tx, owner, id, "อีกครั้ง"), "ALREADY_REVERSED", "ReversalError");
    });
  });

  it("another maker cannot request a reversal for an expense they cannot see", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const id = await approvedExpense(tx, maker(), w);
      await expectCode(expenses.requestReversal(tx, maker(), id, "x"), "NOT_FOUND");
    });
  });

  it("receipt reused after a reversal still triggers the duplicate warning", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const fields = { vendorRef: "INV-REUSE-1", payee: "ร้านเดิม", amount: "800.00", expenseDate: today() };
      const id = await approvedExpense(tx, owner, w, fields);
      await expenses.act(tx, owner, id, "pay", cashPayment(w));
      const { reversalId } = await expenses.requestReversal(tx, owner, id, "จ่ายผิด");
      await reversals.act(tx, checker(), reversalId, "review");
      await reversals.act(tx, approver(), reversalId, "approve");
      await reversals.act(tx, owner, reversalId, "post");

      const again = await draftExpense(tx, owner, w, fields);
      expect((await expenses.preview(tx, owner, again)).duplicates.map((d) => d.id)).toEqual([id]);
      await expectCode(expenses.act(tx, owner, again, "submit"), "DUPLICATE_UNACKNOWLEDGED");
    });
  });
});

describe("expense database guards", () => {
  async function posted(tx: Parameters<typeof world>[0]) {
    const w = await world(tx);
    const owner = maker();
    const id = await approvedExpense(tx, owner, w);
    await expenses.act(tx, owner, id, "pay", cashPayment(w));
    return { id, w, owner };
  }

  it("raw UPDATE of a posted expense fails", async () => {
    await withRollback(async (tx) => {
      const { id } = await posted(tx);
      await expect(
        tx.$executeRawUnsafe(`UPDATE expenses SET payee = 'tamper' WHERE id = '${id}'`),
      ).rejects.toThrow(/posted and cannot be changed/);
    });
  });

  it("raw DELETE or UPDATE of a line of a posted expense fails", async () => {
    await withRollback(async (tx) => {
      const { id } = await posted(tx);
      await expect(
        tx.$executeRawUnsafe(`DELETE FROM expense_lines WHERE expense_id = '${id}'`),
      ).rejects.toThrow(/cannot be changed/);
    });
    await withRollback(async (tx) => {
      const { id } = await posted(tx);
      await expect(
        tx.$executeRawUnsafe(`UPDATE expense_lines SET amount = 1 WHERE expense_id = '${id}'`),
      ).rejects.toThrow(/cannot be changed/);
    });
  });

  it("raw DELETE on any expense fails, even a draft", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      await expect(tx.$executeRawUnsafe(`DELETE FROM expenses WHERE id = '${id}'`)).rejects.toThrow(/cannot be deleted/);
    });
  });
});

describe("expense end to end", () => {
  it("opening 100,000 (60,000 general + 40,000 project) → expense 12,500 from the project → pay → project 27,500 and account 87,500 → reversal → project back to 40,000", async () => {
    await withRollback(async (tx) => {
      // world() ยกมา 50,000 + 40,000 ที่บัญชีเงินสด ปรับเป็นตามเงื่อนไขของโจทย์
      const w = await world(tx, { general: "60000.00", purpose: "40000.00" });
      const owner = maker();

      const id = await draftExpense(tx, owner, w, { purposeId: w.purposeId, amount: "12500.00" });
      expect(await expenses.act(tx, owner, id, "submit")).toMatchObject({ status: "pending_review" });
      await reviewAndApprove((by, action) => expenses.act(tx, by, id, action));
      expect(await expenses.act(tx, owner, id, "pay", cashPayment(w))).toEqual({ status: "posted", warnings: [] });

      const purpose = async () => (await treasury.listPurposes(tx, FINANCE)).find((p) => p.id === w.purposeId);
      const account = async () => (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === w.financialAccountId);
      expect((await purpose())?.balance).toBe("27500.00");
      expect((await account())?.balance).toBe("87500.00");

      const { reversalId } = await expenses.requestReversal(tx, owner, id, "ยกเลิกรายการ");
      await reversals.act(tx, checker(), reversalId, "review");
      await reversals.act(tx, approver(), reversalId, "approve");
      await reversals.act(tx, owner, reversalId, "post");
      expect((await purpose())?.balance).toBe("40000.00");
      expect((await account())?.balance).toBe("100000.00");
    });
  });
});
