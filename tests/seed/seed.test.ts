import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { ledger } from "@/modules/ledger";
import { settings } from "@/modules/settings";
import { SEED_ACCOUNTS, SEED_ACTOR, SEED_EXPENSE_CATEGORIES, seedChart } from "../../prisma/seed-chart";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

describe("seedChart (test data awaiting accountant confirmation)", () => {
  it("creates the base accounts and the ten expense categories, readable afterwards", async () => {
    await withRollback(async (tx) => {
      await seedChart(tx);

      for (const key of [
        "CASH",
        "BANK",
        "AUCTION_RECEIVABLE",
        "AUCTION_REVENUE",
        "DONATION_REVENUE",
        "MEMBER_CODE_REVENUE",
        "BAD_DEBT_EXPENSE",
        "OPENING_BALANCE_EQUITY",
      ]) {
        expect(await ledger.findAccount(tx, key), key).not.toBeNull();
      }

      const categories = await settings.listCategories(tx, { kind: "expense" });
      const names = categories.map((c) => c.name);
      expect(SEED_EXPENSE_CATEGORIES).toHaveLength(10);
      for (const category of SEED_EXPENSE_CATEGORIES) {
        expect(names, category.name).toContain(category.name);
      }
    });
  });

  it("uses unique account codes", () => {
    const codes = SEED_ACCOUNTS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    const keys = SEED_ACCOUNTS.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is idempotent: a second run changes nothing", async () => {
    await withRollback(async (tx) => {
      await seedChart(tx);
      const accountsBefore = await tx.account.count();
      const categoriesBefore = await tx.category.count();
      const auditBefore = (await listAudit(tx, { entityType: "account" })).length;

      await seedChart(tx);

      expect(await tx.account.count()).toBe(accountsBefore);
      expect(await tx.category.count()).toBe(categoriesBefore);
      expect((await listAudit(tx, { entityType: "account" })).length).toBe(auditBefore);
      expect(SEED_ACTOR).toMatch(/^[0-9a-f-]{36}$/);
    });
  });
});
