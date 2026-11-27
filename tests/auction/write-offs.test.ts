import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction, AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import {
  auctionWorld,
  draftWriteOff,
  entryLines,
  paidPayment,
  postReversal,
  postedOpeningSale,
  postedSale,
  postedWriteOff,
} from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, approver, checker, maker, reviewAndApprove, tempDocumentStorage } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const rollbackTest = (fn: (tx: Tx) => Promise<void>) => withRollback(fn);

/** หลังตรวจแล้ว อนุมัติจนครบจำนวน (ผู้อนุมัติใหม่ทุกครั้ง) */
async function approveUntilApproved(tx: Tx, id: string) {
  for (let i = 0; i < 3; i++) {
    if ((await auction.writeOffs.act(tx, approver(), id, "approve")).status === "approved") return;
  }
  throw new Error("write-off did not reach approved");
}

const fails = async (promise: Promise<unknown>, code: AuctionErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AuctionError);
  expect((error as AuctionError).code).toBe(code);
};

describe("auction write-offs", () => {
  it("sale 50,000, paid 30,000, write off 20,000: full approval path, nothing outstanding", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "50000.00");
      await paidPayment(tx, w, saleId, { amount: "30000.00" });

      const id = await draftWriteOff(tx, w, saleId, "20000.00", "ผู้ประมูลหายตัว");
      expect(await auction.writeOffs.act(tx, w.maker, id, "submit")).toEqual({ status: "pending_review" });
      expect(await auction.writeOffs.act(tx, checker(), id, "review")).toEqual({ status: "pending_approval" });
      await approveUntilApproved(tx, id);
      const posted = await auction.writeOffs.act(tx, w.maker, id, "post");
      expect(posted.status).toBe("posted");
      expect(posted.docNumber).toMatch(/^WOF-\d{4}-\d{4}$/);

      expect(await auction.sales.outstanding(tx, saleId)).toBe("0.00");
      const detail = await auction.writeOffs.get(tx, w.maker, id);
      expect(detail).toMatchObject({ amount: "20000.00", reason: "ผู้ประมูลหายตัว", status: "posted", reversed: false });
      expect(await entryLines(tx, detail.journalEntryId as string)).toEqual([
        { key: "AUCTION_RECEIVABLE", debit: "0.00", credit: "20000.00" },
        { key: "BAD_DEBT_EXPENSE", debit: "20000.00", credit: "0.00" },
      ]);
      expect(await auction.sales.get(tx, w.maker, saleId)).toMatchObject({ paid: "30000.00", writtenOff: "20000.00", outstanding: "0.00" });
      expect((await auction.events.summary(tx, w.maker, w.eventId)).writtenOffTotal).toBe("20000.00");
      expect((await listAudit(tx, { entityType: "auction_write_off", entityId: id })).map((a) => a.action)).toEqual([
        "create",
        "submit",
        "post",
      ]);
    }));

  it("allows a partial write-off and leaves the rest outstanding", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "20000.00");
      await postedWriteOff(tx, w, saleId, "5000.00");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("15000.00");
    }));

  it("rejects a write-off above the outstanding amount, without a reason or with a bad amount", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      await paidPayment(tx, w, saleId, { amount: "400.00" });

      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "600.01", reason: "x" }), "EXCEEDS_OUTSTANDING");
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "100.00", reason: "  " }), "REASON_REQUIRED");
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "0", reason: "x" }), "AMOUNT_INVALID");
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "abc", reason: "x" }), "AMOUNT_INVALID");
      await fails(auction.writeOffs.createDraft(tx, checker(), { saleId, amount: "1.00", reason: "x" }), "FORBIDDEN");

      const id = await draftWriteOff(tx, w, saleId, "100.00");
      await fails(auction.writeOffs.saveDraft(tx, w.maker, id, { amount: "600.01" }), "EXCEEDS_OUTSTANDING");
      await fails(auction.writeOffs.saveDraft(tx, w.maker, id, { reason: "" }), "REASON_REQUIRED");
      await auction.writeOffs.saveDraft(tx, w.maker, id, { amount: "600.00", reason: "ค้างนาน" });
      expect(await auction.writeOffs.get(tx, w.maker, id)).toMatchObject({ amount: "600.00", reason: "ค้างนาน" });
    }));

  it("keeps the approver apart from the reviewer", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const id = await draftWriteOff(tx, w, saleId, "100.00");
      await auction.writeOffs.act(tx, w.maker, id, "submit");
      const both = actor(["checker", "approver"], 3);
      await auction.writeOffs.act(tx, both, id, "review");
      await expect(auction.writeOffs.act(tx, both, id, "approve")).rejects.toMatchObject({ code: "SAME_AS_REVIEWER" });
    }));

  it("two write-offs that together exceed the outstanding: the second is refused when posted", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const first = await draftWriteOff(tx, w, saleId, "800.00");
      const second = await draftWriteOff(tx, w, saleId, "800.00");
      for (const id of [first, second]) {
        await auction.writeOffs.act(tx, w.maker, id, "submit");
        await reviewAndApprove((by, action) => auction.writeOffs.act(tx, by, id, action));
      }
      expect((await auction.writeOffs.act(tx, w.maker, first, "post")).status).toBe("posted");
      await fails(auction.writeOffs.act(tx, w.maker, second, "post"), "EXCEEDS_OUTSTANDING");
      expect((await auction.writeOffs.get(tx, w.maker, second)).status).toBe("approved");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("200.00");
    }));

  it("brings the balance back when a write-off is reversed", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const id = await postedWriteOff(tx, w, saleId, "1000.00");
      expect(await auction.sales.outstanding(tx, saleId)).toBe("0.00");

      await fails(auction.sales.requestReversal(tx, w.maker, saleId, "ผิด"), "HAS_ACTIVE_CHILDREN");
      const { reversalId } = await auction.writeOffs.requestReversal(tx, w.maker, id, "ติดตามได้แล้ว");
      await postReversal(tx, reversalId, w.maker);
      expect(await auction.sales.outstanding(tx, saleId)).toBe("1000.00");
      expect((await auction.writeOffs.get(tx, w.maker, id)).reversed).toBe(true);
    }));

  it("can write off an opening sale like any other", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const opening = await postedOpeningSale(tx, w, { amount: "30000.00" });
      await postedWriteOff(tx, w, opening, "30000.00", "ลูกหนี้เสียชีวิต");
      expect(await auction.sales.outstanding(tx, opening)).toBe("0.00");
    }));

  it("locks a posted write-off and refuses one on an unposted or reversed sale", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const id = await postedWriteOff(tx, w, saleId, "100.00");
      await fails(auction.writeOffs.saveDraft(tx, w.maker, id, { amount: "1.00" }), "NOT_DRAFT");

      const { id: draftSale } = await auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId });
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId: draftSale, amount: "1.00", reason: "x" }), "NOT_POSTED");

      const other = await postedSale(tx, w, "500.00");
      const { reversalId } = await auction.sales.requestReversal(tx, w.maker, other, "ผิด");
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId: other, amount: "1.00", reason: "x" }), "REVERSAL_PENDING");
      await postReversal(tx, reversalId, w.maker);
      await fails(auction.writeOffs.createDraft(tx, w.maker, { saleId: other, amount: "1.00", reason: "x" }), "SALE_REVERSED");

      // ต้องเป็นคำสั่งสุดท้าย: trigger ปฏิเสธแล้ว transaction ของเทสใช้ต่อไม่ได้
      await expect(tx.$executeRaw`UPDATE auction_write_offs SET amount = 1 WHERE id = ${id}::uuid`).rejects.toThrow();
    }));

  it("keeps drafts private and lists by sale", () =>
    rollbackTest(async (tx) => {
      const w = await auctionWorld(tx);
      const saleId = await postedSale(tx, w, "1000.00");
      const posted = await postedWriteOff(tx, w, saleId, "100.00");
      const draft = await draftWriteOff(tx, w, saleId, "50.00");
      await fails(auction.writeOffs.get(tx, maker(), draft), "NOT_FOUND");
      await fails(auction.writeOffs.get(tx, actor(["system_admin"]), posted), "NOT_FOUND");
      expect((await auction.writeOffs.list(tx, w.maker, { saleId })).rows.map((r) => r.id).sort()).toEqual([posted, draft].sort());
      expect((await auction.writeOffs.list(tx, checker(), { saleId })).rows.map((r) => r.id)).toEqual([posted]);
      await fails(auction.writeOffs.requestReversal(tx, w.maker, draft, "x"), "NOT_POSTED");
    }));
});
