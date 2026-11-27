import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction, AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import { ledger } from "@/modules/ledger";
import {
  auctionWorld,
  clearedCheque,
  entryLines,
  postReversal,
  postedOpeningSale,
  receivedCheque,
} from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, daysAgo, maker, tempDocumentStorage, today } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const rollbackTest = (fn: (tx: Tx) => Promise<void>) => withRollback(fn);

const fails = async (promise: Promise<unknown>, code: AuctionErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AuctionError);
  expect((error as AuctionError).code).toBe(code);
};

describe("cheque clearing", () => {
  it("clears a cheque into the bank: bank goes up and CHEQUE_PENDING nets to zero", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { paymentId, chequeId } = await receivedCheque(tx, w, { amount: "5000.00" });
      const before = await ledger.balanceOf(tx, { accountKey: "BANK", financialAccountId: w.bankAccountId });

      const clearingId = await clearedCheque(tx, w, chequeId);

      const after = await ledger.balanceOf(tx, { accountKey: "BANK", financialAccountId: w.bankAccountId });
      expect(after.minus(before).toFixed(2)).toBe("5000.00");

      const clearing = await auction.cheques.getClearing(tx, w.maker, clearingId);
      expect(clearing).toMatchObject({ status: "posted", amount: "5000.00", financialAccountId: w.bankAccountId, reversed: false });
      const lines = await entryLines(tx, clearing.journalEntryId as string);
      expect(lines).toEqual([
        { key: "BANK", debit: "5000.00", credit: "0.00" },
        { key: "CHEQUE_PENDING", debit: "0.00", credit: "5000.00" },
      ]);
      const payment = await auction.payments.get(tx, w.maker, paymentId);
      const received = await entryLines(tx, payment.journalEntryId as string);
      const pendingNet = [...received, ...lines]
        .filter((l) => l.key === "CHEQUE_PENDING")
        .reduce((sum, l) => sum + Number(l.debit) - Number(l.credit), 0);
      expect(pendingNet).toBe(0);
      expect((await listAudit(tx, { entityType: "cheque_clearing", entityId: clearingId })).map((a) => a.action)).toEqual([
        "create",
        "submit",
        "post",
      ]);
    }));

  it("lists only cheques that are still waiting, oldest cheque date first", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const newer = await receivedCheque(tx, w, { chequeDate: today() });
      const older = await receivedCheque(tx, w, { paidOn: daysAgo(3), chequeDate: daysAgo(3) });
      const done = await receivedCheque(tx, w);
      await clearedCheque(tx, w, done.chequeId);

      const pending = await auction.cheques.listPending(tx, w.maker);
      expect(pending.map((c) => c.id)).toEqual([older.chequeId, newer.chequeId]);
      expect(pending[0]).toMatchObject({ chequeNo: "0012345", amount: "5000.00", paymentId: older.paymentId });

      // ร่างการเรียกเก็บยังไม่ทำให้เช็คหลุดจากรายการ
      await auction.cheques.createClearing(tx, w.maker, { chequeId: newer.chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      expect((await auction.cheques.listPending(tx, w.maker)).map((c) => c.id)).toEqual([older.chequeId, newer.chequeId]);

      await fails(auction.cheques.listPending(tx, actor(["system_admin"])), "FORBIDDEN");
    }));

  it("refuses to clear a cheque twice", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { chequeId } = await receivedCheque(tx, w);
      const first = await auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      const second = await auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      await auction.cheques.act(tx, w.maker, first.id, "submit");
      await auction.cheques.act(tx, w.maker, second.id, "submit");

      await auction.cheques.act(tx, checker(), first.id, "review");
      await fails(auction.cheques.act(tx, checker(), second.id, "review"), "ALREADY_CLEARED");
      await fails(auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() }), "ALREADY_CLEARED");
    }));

  it("checks the clearing date, the account and the cheque", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { chequeId } = await receivedCheque(tx, w, { paidOn: daysAgo(2), chequeDate: daysAgo(2) });
      const base = { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() };

      await fails(auction.cheques.createClearing(tx, w.maker, { ...base, clearedOn: daysAgo(3) }), "DATE_ORDER");
      await fails(auction.cheques.createClearing(tx, w.maker, { ...base, clearedOn: "2999-01-01" }), "DATE_FUTURE");
      await fails(auction.cheques.createClearing(tx, w.maker, { ...base, financialAccountId: w.financialAccountId }), "ACCOUNT_INVALID");
      await fails(auction.cheques.createClearing(tx, w.maker, { ...base, chequeId: "00000000-0000-4000-8000-000000000000" }), "NOT_FOUND");
      await fails(auction.cheques.createClearing(tx, checker(), base), "FORBIDDEN");

      const opening = await postedOpeningSale(tx, w, { asOf: "2026-09-01", dueOn: "2026-09-15" });
      const { id: paymentId } = await auction.payments.createDraft(tx, w.maker, { saleId: opening });
      await auction.payments.saveDraft(tx, w.maker, paymentId, {
        amount: "100.00",
        paidOn: "2026-10-01",
        method: "cheque",
        chequeNo: "77",
        chequeBank: "กรุงเทพ",
        chequeDate: "2026-10-01",
      });
      await auction.payments.act(tx, w.maker, paymentId, "submit");
      await auction.payments.act(tx, checker(), paymentId, "review");
      const old = await tx.cheque.findFirstOrThrow({ where: { sourceId: paymentId } });
      await fails(
        auction.cheques.createClearing(tx, w.maker, { chequeId: old.id, financialAccountId: w.bankAccountId, clearedOn: "2026-10-15" }),
        "CLEARED_BEFORE_OPENING",
      );
    }));

  it("blocks reversing a cleared cheque until the clearing is reversed first", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { paymentId, chequeId } = await receivedCheque(tx, w);
      const clearingId = await clearedCheque(tx, w, chequeId);

      await fails(auction.payments.requestReversal(tx, w.maker, paymentId, "เช็คเด้ง"), "CHEQUE_CLEARED");

      const { reversalId } = await auction.cheques.requestReversal(tx, w.maker, clearingId, "ธนาคารคืนเช็ค");
      await postReversal(tx, reversalId, w.maker);
      expect((await auction.cheques.getClearing(tx, w.maker, clearingId)).reversed).toBe(true);
      expect((await auction.cheques.listPending(tx, w.maker)).map((c) => c.id)).toEqual([chequeId]);

      const payment = await auction.payments.requestReversal(tx, w.maker, paymentId, "เช็คเด้ง");
      await postReversal(tx, payment.reversalId, w.maker);
      expect(await auction.cheques.listPending(tx, w.maker)).toEqual([]);
      await fails(auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() }), "INVALID");
    }));

  it("keeps clearing drafts private and the reviewer apart from the maker", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { chequeId } = await receivedCheque(tx, w);
      const { id } = await auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      await fails(auction.cheques.getClearing(tx, maker(), id), "NOT_FOUND");
      await fails(auction.cheques.act(tx, maker(), id, "submit"), "NOT_FOUND");
      await auction.cheques.act(tx, w.maker, id, "submit");
      await expect(auction.cheques.act(tx, w.maker, id, "review")).rejects.toMatchObject({ code: "NOT_PERMITTED" });

      const both = actor(["maker", "checker"]);
      const own = await auction.cheques.createClearing(tx, both, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      await auction.cheques.act(tx, both, own.id, "submit");
      await expect(auction.cheques.act(tx, both, own.id, "review")).rejects.toMatchObject({ code: "SAME_AS_MAKER" });
    }));

  it("refuses reversal of a clearing that is not posted", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { chequeId } = await receivedCheque(tx, w);
      const { id } = await auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
      await fails(auction.cheques.requestReversal(tx, w.maker, id, "x"), "NOT_POSTED");
    }));
});
