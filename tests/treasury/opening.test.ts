import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { disconnect, withRollback } from "../helpers/db";
import { ensureSystemChart } from "../helpers/chart";
import { setTestLimits } from "../helpers/limits";
import { FINANCE, newCashAccount } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"], approverTier?: number): Actor => ({
  id: randomUUID(),
  roles,
  ...(approverTier === undefined ? {} : { approverTier }),
});
const tag = () => randomUUID().slice(0, 8);
const opening = treasury.openingBalances;

async function expectCode(promise: Promise<unknown>, code: string, name = "TreasuryError") {
  await expect(promise).rejects.toMatchObject({ name, code });
}

async function newPurpose(tx: Tx) {
  return (await treasury.createPurpose(tx, FINANCE, { name: `ทุน ${tag()}` })).id;
}

/** ร่างยอดยกมาที่กรอกครบ: เงินทั่วไป 3,000 + วัตถุประสงค์ 2,000 (รวม 5,000 ใช้เงื่อนไขอนุมัติระดับ 0) */
async function filledDraft(tx: Tx, maker: Actor, o: { financialAccountId?: string; purposeId?: string } = {}) {
  const financialAccountId = o.financialAccountId ?? (await newCashAccount(tx));
  const purposeId = o.purposeId ?? (await newPurpose(tx));
  const { id } = await opening.createDraft(tx, maker, { financialAccountId });
  await opening.saveDraft(tx, maker, id, {
    asOf: "2026-11-01",
    lines: [
      { purposeId: null, amount: "3000.00" },
      { purposeId, amount: "2000.00" },
    ],
  });
  return { id, financialAccountId, purposeId };
}

async function postOpening(tx: Tx, maker: Actor, id: string) {
  await opening.act(tx, maker, id, "submit");
  await opening.act(tx, actor(["checker"]), id, "review");
  await opening.act(tx, actor(["approver"], 1), id, "approve");
  return opening.act(tx, maker, id, "post");
}

describe("opening balances", () => {
  it("draft needs record.create", async () => {
    await withRollback(async (tx) => {
      const financialAccountId = await newCashAccount(tx);
      await expectCode(opening.createDraft(tx, actor(["checker"]), { financialAccountId }), "FORBIDDEN");
      await expectCode(opening.createDraft(tx, FINANCE, { financialAccountId }), "FORBIDDEN");
      await expectCode(opening.createDraft(tx, actor(["maker"]), { financialAccountId: randomUUID() }), "NOT_FOUND");
      const maker = actor(["maker"]);
      const { id } = await opening.createDraft(tx, maker, { financialAccountId });
      expect((await opening.get(tx, maker, id))?.status).toBe("draft");
      const audit = await listAudit(tx, { entityType: "opening_balance", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create"]);
    });
  });

  it("second active opening for the same account gets OPENING_EXISTS, and a rejected one does not block", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const financialAccountId = await newCashAccount(tx);
      const first = await filledDraft(tx, maker, { financialAccountId });
      await expectCode(opening.createDraft(tx, maker, { financialAccountId }), "OPENING_EXISTS");

      await opening.act(tx, maker, first.id, "submit");
      await opening.act(tx, actor(["checker"]), first.id, "review");
      await opening.act(tx, actor(["approver"], 1), first.id, "reject", { reason: "ยอดไม่ถูก" });
      await opening.createDraft(tx, maker, { financialAccountId });
    });
  });

  it("inactive accounts cannot get a draft", async () => {
    await withRollback(async (tx) => {
      const financialAccountId = await newCashAccount(tx);
      await treasury.deactivateFinancialAccount(tx, FINANCE, financialAccountId, "เลิกใช้");
      await expectCode(opening.createDraft(tx, actor(["maker"]), { financialAccountId }), "INACTIVE");
    });
  });

  it("saveDraft is for the owner and the draft status only", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const { id } = await filledDraft(tx, maker);
      await expectCode(opening.saveDraft(tx, actor(["maker"]), id, { asOf: "2026-11-02" }), "FORBIDDEN");
      await opening.act(tx, maker, id, "submit");
      await expectCode(opening.saveDraft(tx, maker, id, { asOf: "2026-11-02" }), "NOT_DRAFT");
    });
  });

  it("submit needs asOf and a line", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const financialAccountId = await newCashAccount(tx);
      const { id } = await opening.createDraft(tx, maker, { financialAccountId });
      await expectCode(opening.act(tx, maker, id, "submit"), "INVALID");
      await opening.saveDraft(tx, maker, id, { asOf: "2026-11-01" });
      await expectCode(opening.act(tx, maker, id, "submit"), "INVALID");
      await opening.saveDraft(tx, maker, id, { lines: [{ purposeId: null, amount: "10.00" }] });
      expect(await opening.act(tx, maker, id, "submit")).toEqual({ status: "pending_review" });
    });
  });

  it("future asOf is rejected", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { id } = await opening.createDraft(tx, maker, { financialAccountId: await newCashAccount(tx) });
      await expectCode(opening.saveDraft(tx, maker, id, { asOf: "2099-01-01" }), "INVALID");
      await expectCode(opening.saveDraft(tx, maker, id, { asOf: "not-a-date" }), "INVALID");
    });
  });

  it("duplicate purpose line, bad amounts and inactive purposes are rejected", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const purposeId = await newPurpose(tx);
      const { id } = await opening.createDraft(tx, maker, { financialAccountId: await newCashAccount(tx) });
      await expectCode(
        opening.saveDraft(tx, maker, id, {
          lines: [
            { purposeId, amount: "1.00" },
            { purposeId, amount: "2.00" },
          ],
        }),
        "INVALID",
      );
      await expectCode(
        opening.saveDraft(tx, maker, id, {
          lines: [
            { purposeId: null, amount: "1.00" },
            { purposeId: null, amount: "2.00" },
          ],
        }),
        "INVALID",
      );
      await expectCode(opening.saveDraft(tx, maker, id, { lines: [{ purposeId, amount: "0.00" }] }), "INVALID");
      await expectCode(opening.saveDraft(tx, maker, id, { lines: [{ purposeId, amount: "-5" }] }), "INVALID");
      await expectCode(opening.saveDraft(tx, maker, id, { lines: [{ purposeId: randomUUID(), amount: "5.00" }] }), "INVALID");
      await treasury.deactivatePurpose(tx, FINANCE, purposeId, "เลิก");
      await expectCode(opening.saveDraft(tx, maker, id, { lines: [{ purposeId, amount: "5.00" }] }), "INVALID");
    });
  });

  it("saveDraft replaces the lines and audits the change", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { id } = await filledDraft(tx, maker);
      await opening.saveDraft(tx, maker, id, { lines: [{ purposeId: null, amount: "10.00" }] });
      expect((await opening.get(tx, maker, id))?.lines).toEqual([{ purposeId: null, amount: "10.00" }]);
      const audit = await listAudit(tx, { entityType: "opening_balance", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["create", "update", "update"]);
    });
  });

  it("full flow posts Dr CASH/BANK per line with purposeId and Cr OPENING_BALANCE_EQUITY and issues OPN number", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      await ensureSystemChart(tx);
      const maker = actor(["maker"]);
      const bankId = await newCashAccount(tx, "bank");
      const { id, purposeId } = await filledDraft(tx, maker, { financialAccountId: bankId });
      expect(await postOpening(tx, maker, id)).toEqual({ status: "posted" });

      const detail = await opening.get(tx, maker, id);
      expect(detail).toMatchObject({ status: "posted", asOf: "2026-11-01", financialAccountId: bankId });
      expect(detail?.docNumber).toMatch(/^OPN-\d{4}-\d{4}$/);
      expect(detail?.journalEntryId).toBeTruthy();

      const entry = await tx.journalEntry.findUniqueOrThrow({
        where: { id: detail?.journalEntryId as string },
        include: { lines: { include: { account: true } } },
      });
      expect(entry.sourceType).toBe("opening_balance");
      expect(entry.sourceId).toBe(id);
      expect(entry.occurredOn.toISOString().slice(0, 10)).toBe("2026-11-01");
      const debits = entry.lines.filter((l) => Number(l.debit) > 0);
      expect(debits.map((l) => l.account.key)).toEqual(["BANK", "BANK"]);
      expect(debits.map((l) => [l.purposeId, l.debit.toFixed(2), l.financialAccountId]).sort()).toEqual(
        [
          [null, "3000.00", bankId],
          [purposeId, "2000.00", bankId],
        ].sort(),
      );
      const credits = entry.lines.filter((l) => Number(l.credit) > 0);
      expect(credits).toHaveLength(1);
      expect(credits[0]?.account.key).toBe("OPENING_BALANCE_EQUITY");
      expect(credits[0]?.credit.toFixed(2)).toBe("5000.00");
      expect(credits[0]?.purposeId).toBeNull();
    });
  });

  it("balance of the account and of each purpose match the lines", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      await ensureSystemChart(tx);
      const maker = actor(["maker"]);
      const { id, financialAccountId, purposeId } = await filledDraft(tx, maker);
      await postOpening(tx, maker, id);

      const account = (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === financialAccountId);
      expect(account?.balance).toBe("5000.00");
      const purpose = (await treasury.listPurposes(tx, FINANCE)).find((p) => p.id === purposeId);
      expect(purpose).toMatchObject({ balance: "2000.00", committed: "0.00", available: "2000.00" });
      expect((await ledger.balanceOf(tx, { financialAccountId, purposeId: null })).toFixed(2)).toBe("3000.00");
    });
  });

  it("openingAsOf is set after post", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      await ensureSystemChart(tx);
      const maker = actor(["maker"]);
      const { id, financialAccountId } = await filledDraft(tx, maker);
      expect((await treasury.getFinancialAccount(tx, financialAccountId))?.openingAsOf).toBeNull();
      await postOpening(tx, maker, id);
      expect((await treasury.getFinancialAccount(tx, financialAccountId))?.openingAsOf).toBe("2026-11-01");
    });
  });

  it("reversal request on an unposted record is rejected", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const { id } = await filledDraft(tx, maker);
      await expectCode(opening.requestReversal(tx, maker, id, "ผิด"), "INVALID");
    });
  });

  it("after a reversal posts, a new opening can be created and openingAsOf is null", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      await ensureSystemChart(tx);
      const maker = actor(["maker"]);
      const { id, financialAccountId } = await filledDraft(tx, maker);
      await postOpening(tx, maker, id);
      await expectCode(opening.createDraft(tx, maker, { financialAccountId }), "OPENING_EXISTS");

      const { reversalId } = await opening.requestReversal(tx, maker, id, "กรอกยอดผิดบัญชี");
      await reversals.act(tx, actor(["checker"]), reversalId, "review");
      await reversals.act(tx, actor(["approver"], 1), reversalId, "approve");
      await reversals.act(tx, maker, reversalId, "post");

      expect((await treasury.getFinancialAccount(tx, financialAccountId))?.openingAsOf).toBeNull();
      const account = (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === financialAccountId);
      expect(account?.balance).toBe("0.00");
      await opening.createDraft(tx, maker, { financialAccountId });
    });
  });

  it("reversing an opening is refused when a purpose has been spent below the reversal", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      await ensureSystemChart(tx);
      const maker = actor(["maker"]);
      const { id, financialAccountId, purposeId } = await filledDraft(tx, maker);
      await postOpening(tx, maker, id);
      // จ่ายออกจากวัตถุประสงค์ 1,500 ทำให้เหลือ 500 กลับยอดยกมา 2,000 ไม่ได้
      await ledger.postEntry(
        tx,
        {
          sourceType: "test",
          sourceId: randomUUID(),
          occurredOn: "2026-11-05",
          lines: [
            { accountKey: "OPENING_BALANCE_EQUITY", debit: "1500.00" },
            { accountKey: "CASH", credit: "1500.00", financialAccountId, purposeId },
          ],
        },
        randomUUID(),
      );
      const { reversalId } = await opening.requestReversal(tx, maker, id, "ผิดบัญชี");
      await reversals.act(tx, actor(["checker"]), reversalId, "review");
      await reversals.act(tx, actor(["approver"], 1), reversalId, "approve");
      await expectCode(reversals.act(tx, maker, reversalId, "post"), "PURPOSE_NEGATIVE", "ReversalError");
    });
  });

  it("maker cannot see another maker's draft; checkers see it only after submit", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const owner = actor(["maker"]);
      const other = actor(["maker"]);
      const checker = actor(["checker"]);
      const { id } = await filledDraft(tx, owner);

      expect(await opening.get(tx, other, id)).toBeNull();
      expect(await opening.get(tx, checker, id)).toBeNull();
      expect((await opening.list(tx, other)).some((o) => o.id === id)).toBe(false);
      expect((await opening.list(tx, owner)).some((o) => o.id === id)).toBe(true);

      await opening.act(tx, owner, id, "submit");
      expect(await opening.get(tx, other, id)).toBeNull();
      expect((await opening.get(tx, checker, id))?.status).toBe("pending_review");
      expect((await opening.list(tx, checker, { status: ["pending_review"] })).some((o) => o.id === id)).toBe(true);
      expect(await opening.get(tx, actor(["system_admin"]), id)).toBeNull();
    });
  });

  it("cancel from draft needs the owner and a reason", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { id, financialAccountId } = await filledDraft(tx, maker);
      await expectCode(opening.act(tx, maker, id, "cancel"), "REASON_REQUIRED", "ApprovalError");
      expect(await opening.act(tx, maker, id, "cancel", { reason: "สร้างผิดบัญชี" })).toEqual({ status: "cancelled" });
      await opening.createDraft(tx, maker, { financialAccountId });
    });
  });
});
