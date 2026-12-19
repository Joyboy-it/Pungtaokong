import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { treasury } from "@/modules/treasury";
import { ensureSystemChart } from "../helpers/chart";
import { disconnect, withRollback } from "../helpers/db";
import { setTestLimits } from "../helpers/limits";
import { newCashAccount } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"]): Actor => ({ id: randomUUID(), roles });
const opening = treasury.openingBalances;
const transfers = treasury.transfers;

async function setupAccountWithBalance(tx: Tx, amount: string) {
  const id = await newCashAccount(tx, "bank");
  const maker = actor(["maker"]);
  const { id: opId } = await opening.createDraft(tx, maker, { financialAccountId: id });
  await opening.saveDraft(tx, maker, opId, { asOf: "2026-01-01", lines: [{ amount }] });
  await opening.act(tx, maker, opId, "submit");
  await opening.act(tx, actor(["checker"]), opId, "review");
  await opening.act(tx, maker, opId, "post");
  return id;
}

describe("treasury.transfers (DB integration)", () => {
  it("transfers between two bank accounts, keeps total unchanged, and blocks deletion/update after post", async () => {
    await withRollback(async (tx) => {
      await ensureSystemChart(tx);
      await setTestLimits(tx);
      const fromId = await setupAccountWithBalance(tx, "20000.00");
      const toId = await setupAccountWithBalance(tx, "1000.00");

      const maker = actor(["maker"]);
      const checker = actor(["checker"]);

      const { id } = await transfers.createDraft(tx, maker, { fromAccountId: fromId, toAccountId: toId });
      await transfers.saveDraft(tx, maker, id, { amount: "5000.00", transferredOn: "2026-06-01", note: "จัดสรรงบ" });
      await transfers.act(tx, maker, id, "submit");

      // ผู้ทำรายการตรวจเองไม่ได้
      await expect(transfers.act(tx, maker, id, "review")).rejects.toMatchObject({ code: "SAME_AS_MAKER" });

      const posted = await transfers.act(tx, checker, id, "review");
      expect(posted.status).toBe("posted");
      expect(posted.docNumber).toMatch(/^TRF-\d{4}-\d{4}$/);

      const fromBal = await ledger.balanceOf(tx, { accountKey: "BANK", financialAccountId: fromId });
      const toBal = await ledger.balanceOf(tx, { accountKey: "BANK", financialAccountId: toId });
      expect(fromBal.toFixed(2)).toBe("15000.00");
      expect(toBal.toFixed(2)).toBe("6000.00");

      // trigger ป้องกันการลบและแก้ไขหลัง Post
      await expect(tx.$executeRaw`DELETE FROM transfers WHERE id = ${id}::uuid`).rejects.toThrow();
      await expect(tx.$executeRaw`UPDATE transfers SET note = 'hacked' WHERE id = ${id}::uuid`).rejects.toThrow();
    });
  });

  it("blocks over-transfer when source account balance is insufficient", async () => {
    await withRollback(async (tx) => {
      await ensureSystemChart(tx);
      await setTestLimits(tx);
      const fromId = await setupAccountWithBalance(tx, "1000.00");
      const toId = await setupAccountWithBalance(tx, "500.00");

      const maker = actor(["maker"]);
      const { id } = await transfers.createDraft(tx, maker, { fromAccountId: fromId, toAccountId: toId });
      await transfers.saveDraft(tx, maker, id, { amount: "1000.01", transferredOn: "2026-06-01" });

      await expect(transfers.act(tx, maker, id, "submit")).rejects.toMatchObject({
        name: "TreasuryError",
        code: "INSUFFICIENT_BALANCE",
      });
    });
  });
});
