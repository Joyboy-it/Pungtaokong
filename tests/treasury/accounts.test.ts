import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import { putMoney } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"]): Actor => ({ id: randomUUID(), roles });
const FINANCE = () => actor(["finance_admin"]);
const MAKER = () => actor(["maker"]);
const CHECKER = () => actor(["checker"]);

const tag = () => randomUUID().slice(0, 8);

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "TreasuryError", code });
}

describe("treasury financial accounts", () => {
  it("finance_admin creates and lists accounts; maker gets FORBIDDEN", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const name = `เงินสดย่อย ${tag()}`;
      const { id } = await treasury.createFinancialAccount(tx, finance, { name, type: "cash" });

      const rows = await treasury.listFinancialAccounts(tx, finance);
      expect(rows.find((r) => r.id === id)).toMatchObject({ name, type: "cash", active: true, balance: "0.00" });

      await expectCode(treasury.createFinancialAccount(tx, MAKER(), { name: `x ${tag()}`, type: "cash" }), "FORBIDDEN");

      const audit = await listAudit(tx, { entityType: "financial_account", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create"]);
    });
  });

  it("number is masked for roles without account.view_full_number and full for finance_admin", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const { id } = await treasury.createFinancialAccount(tx, finance, {
        name: `ออมทรัพย์ ${tag()}`,
        type: "bank",
        bankName: "กสิกรไทย",
        accountNumber: "123-4-56789-0",
      });
      const asFinance = (await treasury.listFinancialAccounts(tx, finance)).find((r) => r.id === id);
      const asChecker = (await treasury.listFinancialAccounts(tx, CHECKER())).find((r) => r.id === id);
      expect(asFinance?.accountNumber).toBe("123-4-56789-0");
      expect(asChecker?.accountNumber).toBe("••••7890");
    });
  });

  it("duplicate name ignoring case gets DUPLICATE_NAME", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const name = `Petty ${tag()}`;
      await treasury.createFinancialAccount(tx, finance, { name, type: "cash" });
      await expectCode(
        treasury.createFinancialAccount(tx, finance, { name: `  ${name.toUpperCase()} `, type: "cash" }),
        "DUPLICATE_NAME",
      );
    });
  });

  it("bank account without bankName is INVALID", async () => {
    await withRollback(async (tx) => {
      await expectCode(treasury.createFinancialAccount(tx, FINANCE(), { name: `b ${tag()}`, type: "bank" }), "INVALID");
      await expectCode(treasury.createFinancialAccount(tx, FINANCE(), { name: "   ", type: "cash" }), "INVALID");
    });
  });

  it("deactivate needs reason and zero balance (NOT_EMPTY otherwise)", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const { id } = await treasury.createFinancialAccount(tx, finance, { name: `ปิด ${tag()}`, type: "cash" });
      await putMoney(tx, { financialAccountId: id, amount: "100.00" });

      await expectCode(treasury.deactivateFinancialAccount(tx, finance, id, "  "), "REASON_REQUIRED");
      await expectCode(treasury.deactivateFinancialAccount(tx, finance, id, "เลิกใช้"), "NOT_EMPTY");
      await expectCode(treasury.deactivateFinancialAccount(tx, MAKER(), id, "เลิกใช้"), "FORBIDDEN");

      const { id: emptyId } = await treasury.createFinancialAccount(tx, finance, { name: `ว่าง ${tag()}`, type: "cash" });
      await treasury.deactivateFinancialAccount(tx, finance, emptyId, "เลิกใช้");
      const active = await treasury.listFinancialAccounts(tx, finance, { activeOnly: true });
      expect(active.some((r) => r.id === emptyId)).toBe(false);
      const audit = await listAudit(tx, { entityType: "financial_account", entityId: emptyId });
      expect(audit.map((a) => a.action)).toEqual(["create", "deactivate"]);
      expect(audit[1]?.reason).toBe("เลิกใช้");
    });
  });

  it("balances are null for maker and set for checker", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const { id } = await treasury.createFinancialAccount(tx, finance, { name: `ยอด ${tag()}`, type: "cash" });
      await putMoney(tx, { financialAccountId: id, amount: "250.50" });
      const asMaker = (await treasury.listFinancialAccounts(tx, MAKER())).find((r) => r.id === id);
      const asChecker = (await treasury.listFinancialAccounts(tx, CHECKER())).find((r) => r.id === id);
      expect(asMaker?.balance).toBeNull();
      expect(asChecker?.balance).toBe("250.50");
    });
  });

  it("getFinancialAccount returns the ledger key by type and null for unknown ids", async () => {
    await withRollback(async (tx) => {
      const finance = FINANCE();
      const { id } = await treasury.createFinancialAccount(tx, finance, {
        name: `ธ ${tag()}`,
        type: "bank",
        bankName: "ไทยพาณิชย์",
      });
      expect(await treasury.getFinancialAccount(tx, id)).toMatchObject({ id, type: "bank", ledgerKey: "BANK", active: true });
      expect(await treasury.getFinancialAccount(tx, randomUUID())).toBeNull();
    });
  });
});
