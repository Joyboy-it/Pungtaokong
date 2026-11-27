import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { ANONYMIZED_NAME, AuctionError, auction } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import { reversals } from "@/modules/reversals";
import { auctionWorld, draftSale, entryLines, postReversal, postedOpeningSale, postedSale } from "../helpers/auction";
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

  it("refuses to submit when the event date moved past the due date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await draftSale(tx, w);
      await auction.sales.saveDraft(tx, w.maker, id, { dueOn: w.eventDate });
      await auction.events.update(tx, w.maker, w.eventId, { heldOn: daysAgo(1) });

      await fails(auction.sales.act(tx, w.maker, id, "submit"), "DATE_ORDER");
      await auction.sales.saveDraft(tx, w.maker, id, { dueOn: daysAgo(1) });
      expect(await auction.sales.act(tx, w.maker, id, "submit")).toEqual({ status: "pending_review" });
    }));

  it("needs at least one item to submit and validates prices", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId });
      await fails(auction.sales.act(tx, w.maker, id, "submit"), "INCOMPLETE");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ description: "ของ", price: "0" }] }), "AMOUNT_INVALID");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ description: "ของ", price: "abc" }] }), "AMOUNT_INVALID");
      await fails(auction.sales.saveDraft(tx, w.maker, id, { items: [{ description: "  ", price: "10.00" }] }), "INCOMPLETE");
    }));

  it("sums items exactly (0.10 + 0.20 = 0.30)", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId });
      await auction.sales.saveDraft(tx, w.maker, id, {
        items: [
          { description: "ก", price: "0.10" },
          { description: "ข", price: "0.20" },
        ],
      });
      expect((await auction.sales.get(tx, w.maker, id)).total).toBe("0.30");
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
      await fails(auction.sales.createDraft(tx, checker(), { eventId: w.eventId, bidderId: w.bidderId }), "FORBIDDEN");
    }));

  it("lists only what the actor may see, with filters and paging", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const posted = await postedSale(tx, w, "100.00");
      const draft = await draftSale(tx, w, "200.00");

      const own = await auction.sales.list(tx, w.maker, { eventId: w.eventId });
      expect(own.rows.map((r) => r.id).sort()).toEqual([posted, draft].sort());
      const others = await auction.sales.list(tx, checker(), { eventId: w.eventId });
      expect(others.rows.map((r) => r.id)).toEqual([posted]);
      const byStatus = await auction.sales.list(tx, w.maker, { eventId: w.eventId, status: "posted" });
      expect(byStatus.rows.map((r) => r.id)).toEqual([posted]);
      expect((await auction.sales.list(tx, w.maker, { bidderId: w.bidderId })).total).toBe(2);
    }));

  it("posts an opening sale through path B with OPN number and equity journal", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const asOf = daysAgo(40);
      const id = await postedOpeningSale(tx, w, { amount: "30000.00", asOf, dueOn: daysAgo(10) });

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale).toMatchObject({ kind: "opening", status: "posted", total: "30000.00", eventId: null, outstanding: "30000.00" });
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

  it("cannot be skipped to posting: an opening sale needs approval first", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const { id } = await auction.sales.createOpening(tx, w.maker, {
        bidderId: w.bidderId,
        amount: "100.00",
        asOf: daysAgo(10),
        dueOn: daysAgo(5),
      });
      await auction.sales.act(tx, w.maker, id, "submit");
      expect((await auction.sales.act(tx, checker(), id, "review")).status).toBe("pending_approval");
      await expect(auction.sales.act(tx, w.maker, id, "post")).rejects.toMatchObject({ code: "ILLEGAL_TRANSITION" });
    }));

  it("shows an anonymized bidder on old sales while the receivable stays", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "700.00");
      await auction.bidders.anonymize(tx, FINANCE, w.bidderId, "ขอลบข้อมูล");
      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale.bidderName).toBe(ANONYMIZED_NAME);
      expect(sale.outstanding).toBe("700.00");
      await fails(auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId }), "INVALID");
    }));

  it("locks a posted sale and an event date once a sale is posted", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w);
      await fails(auction.sales.saveDraft(tx, w.maker, id, { note: "แก้" }), "NOT_DRAFT");
      await fails(auction.events.update(tx, w.maker, w.eventId, { heldOn: daysAgo(6) }), "EVENT_LOCKED");
      const summary = await auction.events.summary(tx, w.maker, w.eventId);
      expect(summary).toMatchObject({ salesTotal: "50000.00", paidTotal: "0.00", outstanding: "50000.00", saleCount: 1 });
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

  it("drops a reversed sale out of the event summary and the outstanding", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, id, "บันทึกผิด");
      await postReversal(tx, reversalId, w.maker);

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale.reversed).toBe(true);
      expect((await auction.events.summary(tx, w.maker, w.eventId)).saleCount).toBe(0);
      await expect(auction.sales.requestReversal(tx, w.maker, id, "อีกครั้ง")).rejects.toMatchObject({ code: "ALREADY_REVERSED" });
    }));
});
