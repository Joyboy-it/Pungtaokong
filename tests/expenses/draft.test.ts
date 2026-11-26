import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { expenses } from "@/modules/expenses";
import { treasury } from "@/modules/treasury";
import { settings } from "@/modules/settings";
import { disconnect, withRollback } from "../helpers/db";
import { FINANCE } from "../helpers/treasury";
import { actor, daysAgo, maker, today, tempDocumentStorage, world } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "ExpenseError", code });
}

describe("expense drafts", () => {
  it("createDraft needs record.create and starts as an empty draft owned by the maker", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      await expectCode(expenses.createDraft(tx, actor(["checker"])), "FORBIDDEN");
      await expectCode(expenses.createDraft(tx, FINANCE), "FORBIDDEN");
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      const detail = await expenses.get(tx, owner, id);
      expect(detail).toMatchObject({ id, status: "draft", round: 1, makerId: owner.id, total: "0.00", payee: null, flags: [] });
      expect(detail.lines).toEqual([]);
      const audit = await listAudit(tx, { entityType: "expense", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create"]);
    });
  });

  it("createDraft accepts initial fields", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner, {
        payee: "  ร้านก  ",
        expenseDate: today(),
        purposeId: w.purposeId,
        lines: [{ categoryId: w.categoryId, description: "ค่าทราย", amount: "250.00" }],
      });
      expect(await expenses.get(tx, owner, id)).toMatchObject({ payee: "ร้านก", purposeId: w.purposeId, total: "250.00" });
    });
  });

  it("saveDraft by another user gets FORBIDDEN, and only drafts can be saved", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      await expectCode(expenses.saveDraft(tx, maker(), id, { payee: "x" }), "FORBIDDEN");
      await expectCode(expenses.saveDraft(tx, owner, randomUUID(), { payee: "x" }), "NOT_FOUND");
    });
  });

  it("saveDraft with lines replaces the whole set; omitted fields stay", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner, {
        payee: "ร้านข",
        lines: [
          { categoryId: w.categoryId, description: "ก", amount: "10.00" },
          { categoryId: w.secondCategoryId, description: "ข", amount: "20.00" },
        ],
      });
      await expenses.saveDraft(tx, owner, id, { lines: [{ categoryId: w.categoryId, description: "ใหม่", amount: "5.50" }] });
      const detail = await expenses.get(tx, owner, id);
      expect(detail.lines.map((l) => [l.description, l.amount, l.categoryName.startsWith("หมวด ก")])).toEqual([["ใหม่", "5.50", true]]);
      expect(detail.payee).toBe("ร้านข");
      expect(detail.total).toBe("5.50");
      await expenses.saveDraft(tx, owner, id, { payee: "ร้านค" });
      expect((await expenses.get(tx, owner, id)).lines).toHaveLength(1);
    });
  });

  it("a category that has children, an income category and an inactive or unknown one are CATEGORY_INVALID", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      const line = (categoryId: string) => ({ lines: [{ categoryId, description: "x", amount: "1.00" }] });

      await settings.createCategory(tx, { id: randomUUID(), roles: ["system_admin"] }, {
        kind: "expense",
        name: `ย่อย ${randomUUID().slice(0, 6)}`,
        parentId: w.categoryId,
        accountKey: w.categoryAccountKey,
      });
      await expectCode(expenses.saveDraft(tx, owner, id, line(w.categoryId)), "CATEGORY_INVALID");

      const income = (await settings.listCategories(tx, { kind: "income" }))[0];
      if (income) await expectCode(expenses.saveDraft(tx, owner, id, line(income.id)), "CATEGORY_INVALID");

      await settings.deactivateCategory(tx, { id: randomUUID(), roles: ["system_admin"] }, w.secondCategoryId, "เลิกใช้");
      await expectCode(expenses.saveDraft(tx, owner, id, line(w.secondCategoryId)), "CATEGORY_INVALID");
      await expectCode(expenses.saveDraft(tx, owner, id, line(randomUUID())), "CATEGORY_INVALID");
    });
  });

  it("an inactive or unknown purpose is PURPOSE_INVALID", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      const emptyPurpose = (await treasury.createPurpose(tx, FINANCE, { name: `ว่าง ${randomUUID().slice(0, 6)}` })).id;
      await treasury.deactivatePurpose(tx, FINANCE, emptyPurpose, "เลิก");
      await expectCode(expenses.saveDraft(tx, owner, id, { purposeId: emptyPurpose }), "PURPOSE_INVALID");
      await expectCode(expenses.saveDraft(tx, owner, id, { purposeId: randomUUID() }), "PURPOSE_INVALID");
      await expenses.saveDraft(tx, owner, id, { purposeId: null });
    });
  });

  it('amounts reject "1e3", "-5", "0.00", "12.345" and non-strings', async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      for (const amount of ["1e3", "-5", "0.00", "12.345", "", "abc", "1,000.00"]) {
        await expectCode(
          expenses.saveDraft(tx, owner, id, { lines: [{ categoryId: w.categoryId, description: "x", amount }] }),
          "AMOUNT_INVALID",
        );
      }
      await expenses.saveDraft(tx, owner, id, { lines: [{ categoryId: w.categoryId, description: "x", amount: "12.34" }] });
    });
  });

  it("0.1 + 0.2 lines total 0.30 and large totals stay exact", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner, {
        lines: [
          { categoryId: w.categoryId, description: "a", amount: "0.10" },
          { categoryId: w.categoryId, description: "b", amount: "0.20" },
        ],
      });
      expect((await expenses.get(tx, owner, id)).total).toBe("0.30");
      await expenses.saveDraft(tx, owner, id, {
        lines: [
          { categoryId: w.categoryId, description: "a", amount: "9999999999999.99" },
          { categoryId: w.categoryId, description: "b", amount: "0.01" },
        ],
      });
      expect((await expenses.get(tx, owner, id)).total).toBe("10000000000000.00");
    });
  });

  it("a future expenseDate is DATE_FUTURE and an invalid one is DATE_INVALID", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner);
      await expectCode(expenses.saveDraft(tx, owner, id, { expenseDate: "2099-01-01" }), "DATE_FUTURE");
      await expectCode(expenses.saveDraft(tx, owner, id, { expenseDate: "2026-02-30" }), "DATE_INVALID");
      await expectCode(expenses.saveDraft(tx, owner, id, { expenseDate: "yesterday" }), "DATE_INVALID");
      await expenses.saveDraft(tx, owner, id, { expenseDate: today() });
      await expenses.saveDraft(tx, owner, id, { expenseDate: daysAgo(3) });
    });
  });

  it("saveDraft audits the change with before and after", async () => {
    await withRollback(async (tx) => {
      await world(tx);
      const owner = maker();
      const { id } = await expenses.createDraft(tx, owner, { payee: "ก" });
      await expenses.saveDraft(tx, owner, id, { payee: "ข" });
      const audit = await listAudit(tx, { entityType: "expense", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create", "update"]);
      expect(audit[1]).toMatchObject({ before: { payee: "ก" }, after: { payee: "ข" } });
    });
  });
});
