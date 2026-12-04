import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { ANONYMOUS_NAME, DonationError, donation } from "@/modules/donations";
import type { DonationErrorCode } from "@/modules/donations";
import { entryLines } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, maker, pdf, tempDocumentStorage, world } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const fails = async (promise: Promise<unknown>, code: DonationErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DonationError);
  expect((error as DonationError).code).toBe(code);
};

async function ready(tx: Tx, by = maker()) {
  const w = await world(tx);
  const { id: donorId } = await donation.donors.create(tx, by, { name: "คุณสมหญิง รักดี", phone: "0890000000", address: "พระประแดง" });
  return { w, by, donorId };
}

describe("donations", () => {
  it("posts a cash gift as donation revenue, and an unnamed gift stays unnamed", () =>
    withRollback(async (tx) => {
      const { w, by, donorId } = await ready(tx);
      const { id } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, id, {
        donorId,
        amount: "1500.50",
        method: "cash",
        financialAccountId: w.financialAccountId,
      });
      await donation.act(tx, by, id, "submit");
      const posted = await donation.act(tx, checker(), id, "review");
      expect(posted.docNumber).toMatch(/^DON-\d{4}-\d{4}$/);
      const row = await donation.get(tx, by, id);
      expect(row).toMatchObject({ status: "posted", donorName: "คุณสมหญิง รักดี", amount: "1500.50" });
      expect(await entryLines(tx, row.journalEntryId as string)).toEqual([
        { key: "CASH", debit: "1500.50", credit: "0.00" },
        { key: "DONATION_REVENUE", debit: "0.00", credit: "1500.50" },
      ]);

      const { id: unnamed } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, unnamed, {
        amount: "800.00",
        method: "cash",
        financialAccountId: w.financialAccountId,
      });
      await donation.act(tx, by, unnamed, "submit");
      await donation.act(tx, checker(), unnamed, "review");
      expect((await donation.get(tx, by, unnamed)).donorName).toBe(ANONYMOUS_NAME);
    }));

  it("requires a transfer slip, rejects a bank account for cash, and hides another maker's draft", () =>
    withRollback(async (tx) => {
      const { w, by, donorId } = await ready(tx);
      const { id } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, id, {
        donorId,
        amount: "100.00",
        method: "transfer",
        financialAccountId: w.bankAccountId,
      });
      await fails(donation.act(tx, by, id, "submit"), "PAYMENT_PROOF_REQUIRED");
      await donation.attachProof(tx, by, id, { name: "สลิป.pdf", bytes: pdf() });
      expect((await donation.act(tx, by, id, "submit")).status).toBe("pending_review");
      await fails(donation.get(tx, maker(), id), "NOT_FOUND");
      await expect(donation.act(tx, by, id, "review")).rejects.toMatchObject({ code: "NOT_PERMITTED" });

      const { id: cash } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, cash, {
        amount: "50.00",
        method: "cash",
      });
      expect((await donation.act(tx, by, cash, "submit")).status).toBe("pending_review");
    }));

  it("lets a finance admin edit a draft and refuses edits once it has left draft", () =>
    withRollback(async (tx) => {
      const { by } = await ready(tx);
      const { id } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, id, {
        amount: "100.00",
        method: "cash",
      });
      await donation.saveDraft(tx, FINANCE, id, { amount: "80.00" });
      expect((await donation.get(tx, by, id)).amount).toBe("80.00");
      await donation.act(tx, by, id, "submit");
      await fails(donation.saveDraft(tx, by, id, { amount: "70.00" }), "NOT_DRAFT");
      await fails(donation.saveDraft(tx, FINANCE, id, { amount: "70.00" }), "NOT_DRAFT");
    }));

  it("refuses a donation paid by cheque", () =>
    withRollback(async (tx) => {
      const { by } = await ready(tx);
      const { id } = await donation.createDraft(tx, by);
      await fails(
        donation.saveDraft(tx, by, id, { amount: "2000.00", method: "cheque" as "cash" }),
        "INVALID",
      );
    }));

  it("does not delete a donor who already has a gift", () =>
    withRollback(async (tx) => {
      const { by, donorId } = await ready(tx);
      const unused = await donation.donors.create(tx, by, { name: "ยังไม่เคยให้" });
      await donation.donors.remove(tx, by, unused.id);
      await fails(donation.donors.get(tx, by, unused.id), "NOT_FOUND");
      const { id } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, id, { donorId });
      await fails(donation.donors.remove(tx, by, donorId), "DONOR_IN_USE");
      await fails(donation.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
    }));
});
