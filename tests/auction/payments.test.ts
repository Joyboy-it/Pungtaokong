import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction, AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import {
  auctionWorld,
  draftPayment,
  draftSale,
  entryLines,
  paidPayment,
  postReversal,
  postedOpeningSale,
  postedSale,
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

describe("auction payments", () => {
  it("DOC.MD example: sale 50,000, cash 10,000 then transfer 20,000 leaves 20,000", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "50000.00");

      const cash = await paidPayment(tx, w, saleId, { amount: "10000.00", method: "cash" });
      const transfer = await paidPayment(tx, w, saleId, { amount: "20000.00", method: "transfer" });

      const sale = await auction.sales.get(tx, w.maker, saleId);
      expect(sale).toMatchObject({ paid: "30000.00", outstanding: "20000.00" });
      expect(await auction.sales.outstanding(tx, saleId)).toBe("20000.00");

      const cashPayment = await auction.payments.get(tx, w.maker, cash);
      const transferPayment = await auction.payments.get(tx, w.maker, transfer);
      expect(cashPayment.docNumber).toMatch(/^RCT-\d{4}-\d{4}$/);
      expect(transferPayment.docNumber).toMatch(/^RCT-\d{4}-\d{4}$/);
      expect(cashPayment.docNumber).not.toBe(transferPayment.docNumber);
      expect(Number(transferPayment.docNumber?.slice(-4))).toBe(Number(cashPayment.docNumber?.slice(-4)) + 1);

      expect(await entryLines(tx, cashPayment.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "0.00", credit: "10000.00" },
        { key: "CASH", debit: "10000.00", credit: "0.00" },
      ]);
      expect(await entryLines(tx, transferPayment.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "0.00", credit: "20000.00" },
        { key: "BANK", debit: "20000.00", credit: "0.00" },
      ]);
      const cashLine = await tx.journalLine.count({ where: { entryId: cashPayment.journalEntryId as string, financialAccountId: w.financialAccountId } });
      expect(cashLine).toBe(1);

      expect(await auction.events.summary(tx, w.maker, w.eventId)).toMatchObject({
        salesTotal: "50000.00",
        paidTotal: "30000.00",
        outstanding: "20000.00",
      });
      expect((await listAudit(tx, { entityType: "auction_payment", entityId: cash })).map((a) => a.action)).toEqual([
        "create",
        "update",
        "submit",
        "post",
      ]);
    }));

  it("sums exactly: 0.10 + 0.20 = 0.30", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "0.30");
      await paidPayment(tx, w, saleId, { amount: "0.10" });
      await paidPayment(tx, w, saleId, { amount: "0.20" });
      expect(await auction.sales.outstanding(tx, saleId)).toBe("0.00");
    }));

  it("refuses to take more than the outstanding amount", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const id = await draftPayment(tx, w, saleId, { amount: "1000.01" });
      await auction.payments.act(tx, w.maker, id, "submit");
      await fails(auction.payments.act(tx, checker(), id, "review"), "OVERPAYMENT");
      // ย้อนกลับทั้งหมด: ยังเป็นรอตรวจ ไม่มีเลขที่ ไม่มีรายการบัญชี
      const after = await auction.payments.get(tx, w.maker, id);
      expect(after).toMatchObject({ status: "pending_review", docNumber: null, journalEntryId: null });
    }));

  it("two drafts that each cover the full outstanding: the second is refused when it is posted", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const first = await draftPayment(tx, w, saleId, { amount: "1000.00" });
      const second = await draftPayment(tx, w, saleId, { amount: "1000.00" });
      await auction.payments.act(tx, w.maker, first, "submit");
      await auction.payments.act(tx, w.maker, second, "submit");

      expect((await auction.payments.act(tx, checker(), first, "review")).status).toBe("posted");
      await fails(auction.payments.act(tx, checker(), second, "review"), "OVERPAYMENT");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("0.00");
    }));

  it("needs a slip for a transfer and an account of the matching type", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);

      const noSlip = await draftPayment(tx, w, saleId, { method: "transfer", withProof: false });
      await fails(auction.payments.act(tx, w.maker, noSlip, "submit"), "PAYMENT_PROOF_REQUIRED");
      await auction.payments.attachProof(tx, w.maker, noSlip, { name: "สลิป.pdf", bytes: new TextEncoder().encode("%PDF-1.4\nx") });
      expect((await auction.payments.act(tx, w.maker, noSlip, "submit")).status).toBe("pending_review");

      const cashToBank = await draftPayment(tx, w, saleId, { method: "cash", financialAccountId: w.bankAccountId });
      await fails(auction.payments.act(tx, w.maker, cashToBank, "submit"), "ACCOUNT_INVALID");
      const transferToCash = await draftPayment(tx, w, saleId, { method: "transfer", financialAccountId: w.financialAccountId });
      await fails(auction.payments.act(tx, w.maker, transferToCash, "submit"), "ACCOUNT_INVALID");
    }));

  it("checks the dates: not before the sale, not before the account opening, not in the future", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);

      const beforeSale = await draftPayment(tx, w, saleId, { paidOn: daysAgo(6) });
      await fails(auction.payments.act(tx, w.maker, beforeSale, "submit"), "DATE_ORDER");

      const { id } = await auction.payments.createDraft(tx, w.maker, { saleId });
      await fails(auction.payments.saveDraft(tx, w.maker, id, { paidOn: "2999-01-01" }), "DATE_FUTURE");

      const opening = await postedOpeningSale(tx, w, { asOf: "2026-09-01", dueOn: "2026-09-15" });
      const beforeAccount = await draftPayment(tx, w, opening, { paidOn: "2026-10-15" });
      await fails(auction.payments.act(tx, w.maker, beforeAccount, "submit"), "PAID_BEFORE_OPENING");
    }));

  it("needs the cheque details and a cheque date not before the receiving date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const { id } = await auction.payments.createDraft(tx, w.maker, { saleId });
      await auction.payments.saveDraft(tx, w.maker, id, { amount: "500.00", paidOn: today(), method: "cheque" });
      await fails(auction.payments.act(tx, w.maker, id, "submit"), "INCOMPLETE");
      await auction.payments.saveDraft(tx, w.maker, id, { chequeNo: "123", chequeBank: "กรุงไทย", chequeDate: daysAgo(1) });
      await fails(auction.payments.act(tx, w.maker, id, "submit"), "DATE_ORDER");
    }));

  it("records a cheque in CHEQUE_PENDING (not cash or bank) and keeps the cheque", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "5000.00");
      const id = await paidPayment(tx, w, saleId, { amount: "5000.00", method: "cheque", chequeNo: "0099", chequeBank: "กสิกรไทย" });

      const payment = await auction.payments.get(tx, w.maker, id);
      expect(await entryLines(tx, payment.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "0.00", credit: "5000.00" },
        { key: "CHEQUE_PENDING", debit: "5000.00", credit: "0.00" },
      ]);
      const cheques = await tx.cheque.findMany({ where: { sourceType: "auction_payment", sourceId: id } });
      expect(cheques).toHaveLength(1);
      expect(cheques[0]).toMatchObject({ chequeNo: "0099", bank: "กสิกรไทย" });
      expect(cheques[0]?.amount.toFixed(2)).toBe("5000.00");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("0.00");
    }));

  it("keeps the reviewer apart from the maker and drafts private", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const id = await draftPayment(tx, w, saleId);
      await fails(auction.payments.get(tx, maker(), id), "NOT_FOUND");
      await fails(auction.payments.saveDraft(tx, maker(), id, { note: "x" }), "FORBIDDEN");
      await fails(auction.payments.act(tx, maker(), id, "submit"), "NOT_FOUND");
      await fails(auction.payments.createDraft(tx, checker(), { saleId }), "FORBIDDEN");

      await auction.payments.act(tx, w.maker, id, "submit");
      await expect(auction.payments.act(tx, w.maker, id, "review")).rejects.toMatchObject({ code: "NOT_PERMITTED" });
      // ผู้ทำอีกคนที่ไม่ใช่เจ้าของยอดขายและไม่มีสิทธิ์ตรวจ สร้างรับชำระให้ไม่ได้ (มองไม่เห็นยอดขาย)
      await fails(auction.payments.createDraft(tx, maker(), { saleId }), "NOT_FOUND");
    }));

  it("refuses same-person review when one person holds both roles", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const both = actor(["maker", "checker"]);
      const { id: eventId } = await auction.events.create(tx, both, { name: "รอบสอง", heldOn: daysAgo(3) });
      const sale = await draftSale(tx, { ...w, eventId }, "100.00", both);
      await auction.sales.act(tx, both, sale, "submit");
      await auction.sales.act(tx, checker(), sale, "review");

      const { id } = await auction.payments.createDraft(tx, both, { saleId: sale });
      await auction.payments.saveDraft(tx, both, id, { amount: "100.00", paidOn: today(), method: "cash", financialAccountId: w.financialAccountId });
      await auction.payments.act(tx, both, id, "submit");
      await expect(auction.payments.act(tx, both, id, "review")).rejects.toMatchObject({ code: "SAME_AS_MAKER" });
    }));

  it("cannot take payment on an unposted sale", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const draft = await draftSale(tx, w);
      await fails(auction.payments.createDraft(tx, w.maker, { saleId: draft }), "NOT_POSTED");
    }));

  it("locks a posted receipt", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const id = await paidPayment(tx, w, saleId);
      await fails(auction.payments.saveDraft(tx, w.maker, id, { amount: "1.00" }), "NOT_DRAFT");
      await expect(
        tx.$executeRaw`UPDATE auction_payments SET amount = 1 WHERE id = ${id}::uuid`,
      ).rejects.toThrow();
    }));

  it("blocks payments on a sale that is being reversed or already reversed", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const pending = await draftPayment(tx, w, saleId, { amount: "100.00" });
      await auction.payments.act(tx, w.maker, pending, "submit");

      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, saleId, "บันทึกผิด");
      await fails(auction.payments.createDraft(tx, w.maker, { saleId }), "REVERSAL_PENDING");
      await fails(auction.payments.act(tx, checker(), pending, "review"), "REVERSAL_PENDING");

      await postReversal(tx, reversalId, w.maker);
      await fails(auction.payments.createDraft(tx, w.maker, { saleId }), "SALE_REVERSED");
      await fails(auction.payments.act(tx, checker(), pending, "review"), "SALE_REVERSED");
    }));

  it("blocks reversing a sale while a payment is active, and reversing a payment brings the balance back", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const paymentId = await paidPayment(tx, w, saleId, { amount: "400.00" });
      expect(await auction.sales.outstanding(tx, saleId)).toBe("600.00");

      await fails(auction.sales.requestReversal(tx, w.maker, saleId, "ผิด"), "HAS_ACTIVE_CHILDREN");

      const { reversalId } = await auction.payments.requestReversal(tx, w.maker, paymentId, "รับผิดบัญชี");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("600.00");
      await postReversal(tx, reversalId, w.maker);
      expect(await auction.sales.outstanding(tx, saleId)).toBe("1000.00");
      expect((await auction.payments.get(tx, w.maker, paymentId)).reversed).toBe(true);

      await expect(auction.sales.requestReversal(tx, w.maker, saleId, "ผิด")).resolves.toHaveProperty("reversalId");
    }));

  it("lists payments of a sale and refuses reversal of an unposted payment", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const posted = await paidPayment(tx, w, saleId, { amount: "100.00" });
      const draft = await draftPayment(tx, w, saleId, { amount: "50.00" });
      expect((await auction.payments.list(tx, w.maker, { saleId })).rows.map((r) => r.id).sort()).toEqual([posted, draft].sort());
      expect((await auction.payments.list(tx, checker(), { saleId })).rows.map((r) => r.id)).toEqual([posted]);
      await fails(auction.payments.requestReversal(tx, w.maker, draft, "x"), "NOT_POSTED");
    }));

  it("attaches, opens and removes proof only while the payment is a draft", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w);
      const id = await draftPayment(tx, w, saleId, { method: "transfer", withProof: false });
      const { documentId } = await auction.payments.attachProof(tx, w.maker, id, { name: "สลิป.pdf", bytes: new TextEncoder().encode("%PDF-1.4\nabc") });
      expect((await auction.payments.get(tx, w.maker, id)).files.map((f) => f.id)).toEqual([documentId]);
      expect((await auction.payments.openProof(tx, w.maker, id, documentId)).fileName).toBe("สลิป.pdf");
      await auction.payments.removeProof(tx, w.maker, id, documentId, "ผิดไฟล์");
      expect((await auction.payments.get(tx, w.maker, id)).files).toHaveLength(0);

      await auction.payments.attachProof(tx, w.maker, id, { name: "สลิป2.pdf", bytes: new TextEncoder().encode("%PDF-1.4\ndef") });
      await auction.payments.act(tx, w.maker, id, "submit");
      await fails(auction.payments.attachProof(tx, w.maker, id, { name: "x.pdf", bytes: new TextEncoder().encode("%PDF-1.4\nzzz") }), "NOT_DRAFT");
    }));
});
