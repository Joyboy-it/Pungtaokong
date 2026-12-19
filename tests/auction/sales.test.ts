import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { approval } from "@/modules/approval";
import { AuctionError, auction } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import { reversals } from "@/modules/reversals";
import { auctionWorld, catalogProduct, draftSale, entryLines, postReversal, postedOpeningSale, postedSale } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, daysAgo, maker } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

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

describe("auction sales", () => {
  it("posts a sale after review: SAL number and receivable/revenue journal on the auction date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await draftSale(tx, w, "50000.00");

      expect(await auction.sales.act(tx, w.maker, id, "submit")).toEqual({ status: "pending_review" });
      const reviewed = await auction.sales.act(tx, checker(), id, "review");
      expect(reviewed.status).toBe("posted");
      expect(reviewed.docNumber).toMatch(/^SAL-\d{4}-\d{4}$/);

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale).toMatchObject({ kind: "sale", status: "posted", total: "50000.00", outstanding: "50000.00", paid: "0.00" });
      expect(sale.occurredOn).toBe(w.eventDate);
      expect(await entryLines(tx, sale.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "50000.00", credit: "0.00" },
        { key: "AUCTION_REVENUE", debit: "0.00", credit: "50000.00" },
      ]);
      expect(await auction.sales.outstanding(tx, id)).toBe("50000.00");
      expect((await listAudit(tx, { entityType: "auction_sale", entityId: id })).map((a) => a.action)).toEqual([
        "create",
        "update",
        "submit",
        "post",
      ]);
    }));

  it("defaults the due date to the auction date + 14 days and rejects a due date before the auction", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await draftSale(tx, w);
      const expected = new Date(`${w.eventDate}T00:00:00.000Z`);
      expected.setUTCDate(expected.getUTCDate() + 14);
      expect((await auction.sales.get(tx, w.maker, id)).dueOn).toBe(expected.toISOString().slice(0, 10));

      await fails(auction.sales.saveDraft(tx, w.maker, id, { dueOn: daysAgo(6) }), "DATE_ORDER");
      await auction.sales.saveDraft(tx, w.maker, id, { dueOn: w.eventDate });
      expect((await auction.sales.get(tx, w.maker, id)).dueOn).toBe(w.eventDate);
    }));

  it("keeps the auction date on the sale and rejects a missing, malformed or future date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await draftSale(tx, w);
      expect(await auction.sales.get(tx, w.maker, id)).toMatchObject({ heldOn: w.eventDate, occurredOn: w.eventDate });

      await fails(auction.sales.createDraft(tx, w.maker, { heldOn: "2999-01-01", bidderId: w.bidderId }), "DATE_FUTURE");
      await fails(auction.sales.createDraft(tx, w.maker, { heldOn: "2026-02-30", bidderId: w.bidderId }), "DATE_INVALID");
      await fails(auction.sales.createDraft(tx, w.maker, { heldOn: "", bidderId: w.bidderId }), "DATE_INVALID");
    }));

  it("needs at least one item to submit and validates prices", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      const productId = await catalogProduct(tx, w.maker, { salePrice: "10.00" });
      await fails(auction.sales.act(tx, w.maker, id, "submit"), "INCOMPLETE");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "-1", quantity: 1 }] }), "AMOUNT_INVALID");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "abc", quantity: 1 }] }), "AMOUNT_INVALID");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "10.00", quantity: 0 }] }), "AMOUNT_INVALID");
      // อนุญาตราคา 0 ต่อบรรทัด (ของแถม) แต่ทั้งบิลต้องรวมมากกว่า 0 ก่อนส่งตรวจ/ลงบัญชี
      await auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "0", quantity: 1 }] });
      await fails(auction.sales.act(tx, w.maker, id, "submit"), "AMOUNT_INVALID");
      await fails(auction.sales.postDirect(tx, w.maker, id), "AMOUNT_INVALID");
      await auction.products.update(tx, w.maker, productId, { status: "inactive" });
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "10.00", quantity: 1 }] }), "INVALID");
    }));

  it("sums items exactly (0.10 + 0.20 = 0.30) and multiplies quantity (2 x 10.50 = 21.00)", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      const first = await catalogProduct(tx, w.maker, { name: "ก", salePrice: "0.10" });
      const second = await catalogProduct(tx, w.maker, { name: "ข", salePrice: "0.20" });
      await auction.sales.saveDraft(tx, w.maker, id, {
        items: [
          { productId: first, price: "0.10", quantity: 1 },
          { productId: second, price: "0.20", quantity: 1 },
        ],
      });
      expect((await auction.sales.get(tx, w.maker, id)).total).toBe("0.30");

      const priced = await catalogProduct(tx, w.maker, { salePrice: "10.50" });
      await auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId: priced, price: "10.50", quantity: 2 }] });
      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale.total).toBe("21.00");
      expect(sale.items[0]?.lineTotal).toBe("21.00");
    }));

  it("keeps the maker from reviewing their own sale and keeps drafts private", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await draftSale(tx, w);

      await fails(auction.sales.get(tx, maker(), id), "NOT_FOUND");
      await fails(auction.sales.get(tx, checker(), id), "NOT_FOUND");
      await fails(auction.sales.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
      await fails(auction.sales.saveDraft(tx, maker(), id, { note: "x" }), "FORBIDDEN");
      await fails(auction.sales.act(tx, maker(), id, "submit"), "NOT_FOUND");

      await auction.sales.act(tx, w.maker, id, "submit");
      await expect(auction.sales.act(tx, w.maker, id, "review")).rejects.toMatchObject({ code: "NOT_PERMITTED" });
      const both = actor(["maker", "checker"]);
      const own = await draftSale(tx, w, "100.00", both);
      await auction.sales.act(tx, both, own, "submit");
      await expect(auction.sales.act(tx, both, own, "review")).rejects.toMatchObject({ code: "SAME_AS_MAKER" });
      await fails(auction.sales.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
      expect((await auction.sales.get(tx, checker(), id)).status).toBe("pending_review");
      await fails(auction.sales.createDraft(tx, checker(), { heldOn: w.eventDate, bidderId: w.bidderId }), "FORBIDDEN");
    }));

  it("lists only what the actor may see, with filters and paging", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const posted = await postedSale(tx, w, "100.00");
      const draft = await draftSale(tx, w, "200.00");

      const own = await auction.sales.list(tx, w.maker, { bidderId: w.bidderId });
      expect(own.rows.map((r) => r.id).sort()).toEqual([posted, draft].sort());
      const others = await auction.sales.list(tx, checker(), { bidderId: w.bidderId });
      expect(others.rows.map((r) => r.id)).toEqual([posted]);
      const byStatus = await auction.sales.list(tx, w.maker, { bidderId: w.bidderId, status: "posted" });
      expect(byStatus.rows.map((r) => r.id)).toEqual([posted]);
      expect((await auction.sales.list(tx, w.maker, { bidderId: w.bidderId })).total).toBe(2);
    }));

  it("posts an opening sale through path B with OPN number and equity journal", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const asOf = daysAgo(40);
      const id = await postedOpeningSale(tx, w, { amount: "30000.00", asOf, dueOn: daysAgo(10) });

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale).toMatchObject({ kind: "opening", status: "posted", total: "30000.00", heldOn: null, outstanding: "30000.00" });
      expect(sale.docNumber).toMatch(/^OPN-\d{4}-\d{4}$/);
      expect(sale.occurredOn).toBe(asOf);
      expect(await entryLines(tx, sale.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "30000.00", credit: "0.00" },
        { key: "OPENING_BALANCE_EQUITY", debit: "0.00", credit: "30000.00" },
      ]);
      expect(await auction.sales.outstanding(tx, id)).toBe("30000.00");
    }));

  it("validates an opening sale", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const base = { bidderId: w.bidderId, amount: "100.00", asOf: daysAgo(10), dueOn: daysAgo(5) };
      await fails(auction.sales.createOpening(tx, w.maker, { ...base, amount: "0" }), "AMOUNT_INVALID");
      await fails(auction.sales.createOpening(tx, w.maker, { ...base, asOf: "2999-01-01" }), "DATE_FUTURE");
      await fails(auction.sales.createOpening(tx, w.maker, { ...base, dueOn: daysAgo(11) }), "DATE_ORDER");
      await fails(auction.sales.createOpening(tx, checker(), base), "FORBIDDEN");
    }));

  it("an opening sale is ready to post after review and cannot be posted before that", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createOpening(tx, w.maker, {
        bidderId: w.bidderId,
        amount: "100.00",
        asOf: daysAgo(10),
        dueOn: daysAgo(5),
      });
      expect((await approval.statusOf(tx, "auction_sale", id))?.path).toBe("C");
      await auction.sales.act(tx, w.maker, id, "submit");
      await expect(auction.sales.act(tx, w.maker, id, "post")).rejects.toMatchObject({ code: "ILLEGAL_TRANSITION" });
      expect((await auction.sales.act(tx, checker(), id, "review")).status).toBe("approved");
      expect((await auction.sales.get(tx, w.maker, id)).docNumber).toBeNull();
    }));

  it("keeps the posted sale name after the person is anonymized, and blocks a new sale to them", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "700.00");
      await auction.bidders.anonymize(tx, FINANCE, w.bidderId, "ขอลบข้อมูล");
      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale.bidderName).toBe("คุณสมชาย ใจดี");
      expect(sale.outstanding).toBe("700.00");
      await fails(auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId }), "INVALID");
    }));

  it("locks a posted sale and its auction date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w);
      await fails(auction.sales.saveDraft(tx, w.maker, id, { note: "แก้" }), "NOT_DRAFT");
      await expect(tx.$executeRaw`UPDATE auction_sales SET held_on = ${daysAgo(6)}::date WHERE id = ${id}::uuid`).rejects.toThrow();
    }));

  it("refuses reversal of an unposted sale and blocks a duplicate request", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const draft = await draftSale(tx, w);
      await fails(auction.sales.requestReversal(tx, w.maker, draft, "ผิด"), "NOT_POSTED");

      const posted = await postedSale(tx, w);
      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, posted, "บันทึกผิด");
      await expect(auction.sales.requestReversal(tx, w.maker, posted, "ซ้ำ")).rejects.toMatchObject({ code: "ALREADY_REQUESTED" });
      expect((await reversals.get(tx, reversalId))?.sourceType).toBe("auction_sale");
    }));

  it("marks a reversed sale as reversed and blocks a second reversal", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, id, "บันทึกผิด");
      await postReversal(tx, reversalId, w.maker);

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale.reversed).toBe(true);
      await expect(auction.sales.requestReversal(tx, w.maker, id, "อีกครั้ง")).rejects.toMatchObject({ code: "ALREADY_REVERSED" });
    }));

  it("copies the catalog cost at post and does not change it when the catalog changes later", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const productId = await catalogProduct(tx, w.maker, { cost: "10.00", salePrice: "10.50", stockQty: 4 });
      const { id } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await auction.sales.saveDraft(tx, w.maker, id, { items: [{ productId, price: "10.50", quantity: 2 }] });
      await auction.products.update(tx, w.maker, productId, { cost: "7.00" });
      await auction.sales.act(tx, w.maker, id, "submit");
      await auction.sales.act(tx, checker(), id, "review");

      expect((await auction.sales.get(tx, w.maker, id)).items[0]?.cost).toBe("7.00");
      expect((await auction.products.get(tx, w.maker, productId)).stockQty).toBe(4);
      await auction.products.update(tx, w.maker, productId, { cost: "99.00" });
      expect((await auction.sales.get(tx, w.maker, id)).items[0]?.cost).toBe("7.00");
    }));

  it("posts a full cash sale and its receipt together, and rejects cash when the auction date is in the future or the account is not cash", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const productId = await catalogProduct(tx, w.maker, { salePrice: "10.50", cost: "1.00" });
      const { id } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await auction.sales.saveDraft(tx, w.maker, id, {
        items: [{ productId, price: "10.50", quantity: 2 }],
        settlement: "cash",
        cashAccountId: w.financialAccountId,
      });
      const companionId = (await auction.sales.get(tx, w.maker, id)).cashPaymentId as string;
      await auction.sales.saveDraft(tx, w.maker, id, { settlement: "installment" });
      expect((await auction.sales.get(tx, w.maker, id)).cashPaymentId).toBeNull();
      expect((await auction.payments.get(tx, w.maker, companionId)).status).toBe("cancelled");

      await auction.sales.saveDraft(tx, w.maker, id, { settlement: "cash", cashAccountId: w.bankAccountId });
      await fails(auction.sales.act(tx, w.maker, id, "submit"), "ACCOUNT_INVALID");

      await auction.sales.saveDraft(tx, w.maker, id, { settlement: "cash", cashAccountId: w.financialAccountId });
      await auction.sales.act(tx, w.maker, id, "submit");
      const pendingPayment = (await auction.sales.get(tx, checker(), id)).cashPaymentId as string;
      await fails(auction.payments.act(tx, checker(), pendingPayment, "review"), "NOT_POSTED");
      const reviewed = await auction.sales.act(tx, checker(), id, "review");
      expect(reviewed.docNumber).toMatch(/^SAL-/);
      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale).toMatchObject({ settlement: "cash", total: "21.00", paid: "21.00", outstanding: "0.00" });
      const payment = await auction.payments.get(tx, w.maker, sale.cashPaymentId as string);
      expect(payment.docNumber).toMatch(/^RCT-/);
      expect(payment.paidOn).toBe(w.eventDate);
      expect(await entryLines(tx, payment.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "0.00", credit: "21.00" },
        { key: "CASH", debit: "21.00", credit: "0.00" },
      ]);

      const future = new Date(`${w.eventDate}T00:00:00.000Z`);
      future.setUTCDate(future.getUTCDate() + 30);
      const futureDay = future.toISOString().slice(0, 10);
      const { id: later } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await tx.$executeRaw`UPDATE auction_sales SET held_on = ${futureDay}::date WHERE id = ${later}::uuid`;
      await fails(
        auction.sales.saveDraft(tx, w.maker, later, { settlement: "cash", cashAccountId: w.financialAccountId }),
        "DATE_FUTURE",
      );
    }));
});
