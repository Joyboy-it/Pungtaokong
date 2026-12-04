import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction, AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import {
  auctionWorld,
  paidPayment,
  postReversal,
  postedOpeningSale,
  postedSale,
  postedSaleDue,
  postedWriteOff,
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

const plusDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("receivables and aging", () => {
  it("puts a sale in the right aging bucket, counted from the due date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const due = w.eventDate;
      const id = await postedSaleDue(tx, w, "20000.00", due);

      const cases: [number, string, number][] = [
        [-3, "not_due", 0],
        [0, "not_due", 0],
        [1, "d1_7", 1],
        [7, "d1_7", 7],
        [8, "d8_15", 8],
        [10, "d8_15", 10],
        [15, "d8_15", 15],
        [16, "d16_30", 16],
        [30, "d16_30", 30],
        [31, "d31_60", 31],
        [60, "d31_60", 60],
        [61, "over_60", 61],
      ];
      for (const [offset, bucket, daysOverdue] of cases) {
        const { rows } = await auction.receivables.list(tx, w.maker, { today: plusDays(due, offset) });
        const row = rows.find((r) => r.saleId === id);
        expect(row, `offset ${offset}`).toMatchObject({ bucket, daysOverdue, outstanding: "20000.00", dueOn: due });
      }
    }));

  it("totals per bucket add up to the grand total, and filters narrow the rows", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const due = w.eventDate;
      await postedSaleDue(tx, w, "1000.00", plusDays(due, 20)); // ยังไม่ถึงกำหนด
      await postedSaleDue(tx, w, "2000.00", plusDays(due, 5)); // ณ asOf เกินกำหนด 5 วัน
      await postedSaleDue(tx, w, "4000.00", due); // ณ asOf เกินกำหนด 10 วัน
      const asOf = plusDays(due, 10);

      const all = await auction.receivables.list(tx, w.maker, { today: asOf });
      expect(all.rows).toHaveLength(3);
      expect(all.totals).toEqual({
        not_due: "1000.00",
        d1_7: "2000.00",
        d8_15: "4000.00",
        d16_30: "0.00",
        d31_60: "0.00",
        over_60: "0.00",
      });
      expect(all.total).toBe("7000.00");
      // เกินกำหนดนานสุดก่อน
      expect(all.rows.map((r) => r.outstanding)).toEqual(["4000.00", "2000.00", "1000.00"]);

      const onlyLate = await auction.receivables.list(tx, w.maker, { today: asOf, bucket: "d8_15" });
      expect(onlyLate.rows.map((r) => r.outstanding)).toEqual(["4000.00"]);
      expect(onlyLate.total).toBe("7000.00");
    }));

  it("drops sales that are paid, written off or reversed, and shows partial payments", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const paid = await postedSale(tx, w, "1000.00");
      const written = await postedSale(tx, w, "2000.00");
      const reversed = await postedSale(tx, w, "3000.00");
      const partial = await postedSale(tx, w, "4000.00");

      await paidPayment(tx, w, paid, { amount: "1000.00" });
      await postedWriteOff(tx, w, written, "2000.00");
      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, reversed, "ผิด");
      await postReversal(tx, reversalId, w.maker);
      await paidPayment(tx, w, partial, { amount: "1500.00" });

      const { rows, total } = await auction.receivables.list(tx, w.maker);
      expect(rows.map((r) => [r.saleId, r.outstanding])).toEqual([[partial, "2500.00"]]);
      expect(total).toBe("2500.00");
    }));

  it("includes opening sales, aged from their due date, with no auction date", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedOpeningSale(tx, w, { amount: "30000.00", asOf: daysAgo(100), dueOn: daysAgo(70) });
      const { rows } = await auction.receivables.list(tx, w.maker);
      expect(rows.find((r) => r.saleId === id)).toMatchObject({
        kind: "opening",
        heldOn: null,
        bucket: "over_60",
        daysOverdue: 70,
        outstanding: "30000.00",
        docNumber: expect.stringMatching(/^OPN-/) as unknown,
      });
    }));

  it("shows each actor only the sales they may see, per bidder when asked", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      const { id: other } = await auction.bidders.create(tx, w.maker, { kind: "company", name: "บริษัท ทดสอบ จำกัด" });

      expect((await auction.receivables.list(tx, checker())).rows.map((r) => r.saleId)).toEqual([id]);
      expect((await auction.receivables.list(tx, maker())).rows).toEqual([]);
      expect((await auction.receivables.list(tx, actor(["system_admin"]))).rows).toEqual([]);
      expect((await auction.receivables.list(tx, w.maker, { bidderId: other })).rows).toEqual([]);

      const mine = await auction.receivables.byBidder(tx, w.maker, w.bidderId);
      expect(mine.rows.map((r) => r.saleId)).toEqual([id]);
      expect(mine.total).toBe("1000.00");
      expect(mine.rows[0]).toMatchObject({ bidderName: "คุณสมชาย ใจดี", heldOn: w.eventDate });
    }));
});

describe("follow-up notes", () => {
  it("appends notes, shows the latest on the receivable, and cannot be edited", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      expect((await auction.receivables.list(tx, w.maker)).rows[0]?.lastFollowUp).toBeNull();

      const first = await auction.followUps.add(tx, checker(), { saleId: id, note: "โทรแล้ว ไม่รับสาย" });
      const promisedOn = plusDays(today(), 7);
      const second = await auction.followUps.add(tx, w.maker, { saleId: id, note: "นัดโอนสัปดาห์หน้า", promisedOn, assignee: "คุณนิดา" });

      const notes = await auction.followUps.list(tx, w.maker, id);
      expect(notes.map((n) => n.id)).toEqual([second.id, first.id]);
      expect(notes[0]).toMatchObject({ note: "นัดโอนสัปดาห์หน้า", promisedOn, assignee: "คุณนิดา" });

      const row = (await auction.receivables.list(tx, w.maker)).rows[0];
      expect(row?.lastFollowUp).toMatchObject({ promisedOn, assignee: "คุณนิดา" });
      expect((await listAudit(tx, { entityType: "auction_follow_up", entityId: second.id })).map((a) => a.action)).toEqual(["create"]);

      await expect(tx.$executeRaw`UPDATE auction_follow_ups SET note = 'x' WHERE id = ${first.id}::uuid`).rejects.toThrow();
    }));

  it("validates the note and the promised date, and who may add one", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      await fails(auction.followUps.add(tx, w.maker, { saleId: id, note: "  " }), "INCOMPLETE");
      await fails(auction.followUps.add(tx, w.maker, { saleId: id, note: "x", promisedOn: daysAgo(1) }), "DATE_ORDER");
      await fails(auction.followUps.add(tx, w.maker, { saleId: id, note: "x", promisedOn: "2026-02-30" }), "DATE_INVALID");
      await fails(auction.followUps.add(tx, actor(["system_admin"]), { saleId: id, note: "x" }), "FORBIDDEN");
      await fails(auction.followUps.add(tx, maker(), { saleId: id, note: "x" }), "NOT_FOUND");
      await fails(auction.followUps.list(tx, actor(["system_admin"]), id), "NOT_FOUND");
    }));

  it("refuses notes on a sale with nothing outstanding or that is not posted", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const id = await postedSale(tx, w, "1000.00");
      await paidPayment(tx, w, id, { amount: "1000.00" });
      await fails(auction.followUps.add(tx, w.maker, { saleId: id, note: "x" }), "NOT_OUTSTANDING");

      const { id: draft } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await fails(auction.followUps.add(tx, w.maker, { saleId: draft, note: "x" }), "NOT_POSTED");
    }));
});
