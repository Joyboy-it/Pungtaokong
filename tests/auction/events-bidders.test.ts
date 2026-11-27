import { afterAll, describe, expect, it } from "vitest";
import { auction, AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, daysAgo, maker, today } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

async function expectCode(promise: Promise<unknown>, code: AuctionErrorCode) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AuctionError);
  expect((error as AuctionError).code).toBe(code);
}

describe("auction events", () => {
  it("creates an event with an AUC number and an audit row", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id, docNumber } = await auction.events.create(tx, by, { name: "ประมูลปีใหม่", heldOn: today(), place: "ศาลาวัด" });
      expect(docNumber).toMatch(/^AUC-\d{4}-\d{4}$/);
      const detail = await auction.events.get(tx, by, id);
      expect(detail).toMatchObject({ id, docNumber, name: "ประมูลปีใหม่", heldOn: today(), place: "ศาลาวัด" });
      const rows = await listAudit(tx, { entityType: "auction_event", entityId: id });
      expect(rows.map((row) => row.action)).toEqual(["create"]);
      expect(rows[0]?.actorId).toBe(by.id);
    });
  });

  it("rejects a blank name, a future date and an invalid date", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      await expectCode(auction.events.create(tx, by, { name: "   ", heldOn: today() }), "INCOMPLETE");
      await expectCode(auction.events.create(tx, by, { name: "รอบ", heldOn: "2999-01-01" }), "DATE_FUTURE");
      await expectCode(auction.events.create(tx, by, { name: "รอบ", heldOn: "2026-02-30" }), "DATE_INVALID");
    });
  });

  it("only a maker may create or change an event", async () => {
    await withRollback(async (tx) => {
      await expectCode(auction.events.create(tx, checker(), { name: "รอบ", heldOn: today() }), "FORBIDDEN");
      const { id } = await auction.events.create(tx, maker(), { name: "รอบ", heldOn: today() });
      await expectCode(auction.events.update(tx, checker(), id, { name: "แก้" }), "FORBIDDEN");
    });
  });

  it("updates details and keeps a before/after audit row", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await auction.events.create(tx, by, { name: "รอบ", heldOn: today() });
      await auction.events.update(tx, by, id, { name: "รอบใหม่", place: "ลานจอดรถ", heldOn: daysAgo(1) });
      expect(await auction.events.get(tx, by, id)).toMatchObject({ name: "รอบใหม่", place: "ลานจอดรถ", heldOn: daysAgo(1) });
      const rows = await listAudit(tx, { entityType: "auction_event", entityId: id });
      expect(rows.map((row) => row.action)).toEqual(["create", "update"]);
      expect(rows[1]?.before).toMatchObject({ name: "รอบ" });
      expect(rows[1]?.after).toMatchObject({ name: "รอบใหม่" });
    });
  });

  it("hides events from people with no finance permission", async () => {
    await withRollback(async (tx) => {
      const { id } = await auction.events.create(tx, maker(), { name: "รอบ", heldOn: today() });
      const outsider = actor(["system_admin"]);
      await expectCode(auction.events.get(tx, outsider, id), "NOT_FOUND");
      await expectCode(auction.events.list(tx, outsider), "FORBIDDEN");
      expect(await auction.events.get(tx, checker(), id)).toMatchObject({ id });
    });
  });

  it("lists the newest event first, ten per page", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const older = await auction.events.create(tx, by, { name: "เก่า", heldOn: daysAgo(30) });
      const newer = await auction.events.create(tx, by, { name: "ใหม่", heldOn: daysAgo(1) });
      const page = await auction.events.list(tx, by);
      const ids = page.rows.map((row) => row.id);
      expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
      expect(page.rows.length).toBeLessThanOrEqual(10);
      expect(page.total).toBeGreaterThanOrEqual(2);
    });
  });

  it("an event with no sales summarises to zero in every column", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await auction.events.create(tx, by, { name: "รอบ", heldOn: today() });
      expect(await auction.events.summary(tx, by, id)).toEqual({
        salesTotal: "0.00",
        paidTotal: "0.00",
        writtenOffTotal: "0.00",
        outstanding: "0.00",
        saleCount: 0,
      });
    });
  });
});

describe("bidders", () => {
  it("creates a bidder with a BID code and audits only the field names", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id, code } = await auction.bidders.create(tx, by, { kind: "person", name: "สมศักดิ์ ใจดี", phone: "0812345678" });
      expect(code).toMatch(/^BID-\d{4}-\d{4}$/);
      expect(await auction.bidders.get(tx, by, id)).toMatchObject({ id, code, kind: "person", name: "สมศักดิ์ ใจดี", phone: "0812345678", anonymized: false });
      const rows = await listAudit(tx, { entityType: "bidder", entityId: id });
      expect(rows.map((row) => row.action)).toEqual(["create"]);
      expect(JSON.stringify(rows[0]?.after)).not.toContain("สมศักดิ์");
      expect(JSON.stringify(rows[0]?.after)).not.toContain("0812345678");
    });
  });

  it("rejects a blank name and an unknown kind, and only a maker may create", async () => {
    await withRollback(async (tx) => {
      await expectCode(auction.bidders.create(tx, maker(), { kind: "person", name: " " }), "INCOMPLETE");
      await expectCode(auction.bidders.create(tx, maker(), { kind: "robot" as "person", name: "x" }), "INVALID");
      await expectCode(auction.bidders.create(tx, checker(), { kind: "person", name: "x" }), "FORBIDDEN");
    });
  });

  it("searches by name, code or phone", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const a = await auction.bidders.create(tx, by, { kind: "person", name: "ทดสอบค้นหา หนึ่ง", phone: "0899990001" });
      await auction.bidders.create(tx, by, { kind: "company", name: "บริษัทอื่น จำกัด", phone: "0899990002" });
      const byName = await auction.bidders.list(tx, by, { q: "ค้นหา หนึ่ง" });
      expect(byName.rows.map((row) => row.id)).toEqual([a.id]);
      expect((await auction.bidders.list(tx, by, { q: a.code })).rows.map((row) => row.id)).toEqual([a.id]);
      expect((await auction.bidders.list(tx, by, { q: "0899990001" })).rows.map((row) => row.id)).toEqual([a.id]);
    });
  });

  it("updates a bidder", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await auction.bidders.create(tx, by, { kind: "person", name: "ก" });
      await auction.bidders.update(tx, by, id, { name: "ข", phone: "0800000000" });
      expect(await auction.bidders.get(tx, by, id)).toMatchObject({ name: "ข", phone: "0800000000" });
    });
  });

  it("anonymize clears the name and phone, keeps the bidder, and the audit row has no original data", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await auction.bidders.create(tx, by, { kind: "person", name: "สมชาย นามสมมติ", phone: "0877777777" });
      await auction.bidders.anonymize(tx, FINANCE, id, "ผู้ประมูลขอให้ลบข้อมูล");
      const bidder = await auction.bidders.get(tx, by, id);
      expect(bidder).toMatchObject({ name: "ผู้ประมูลที่ลบข้อมูลแล้ว", phone: null, anonymized: true });
      const rows = await listAudit(tx, { entityType: "bidder", entityId: id });
      expect(rows.map((row) => row.action)).toEqual(["create", "anonymize"]);
      expect(JSON.stringify(rows)).not.toContain("สมชาย");
      expect(JSON.stringify(rows)).not.toContain("0877777777");
      expect(rows[1]?.reason).toBe("ผู้ประมูลขอให้ลบข้อมูล");
      await expectCode(auction.bidders.update(tx, by, id, { name: "ตั้งชื่อใหม่" }), "INVALID");
      await expectCode(auction.bidders.anonymize(tx, FINANCE, id, "ซ้ำ"), "INVALID");
    });
  });

  it("anonymize needs treasury.manage and a reason", async () => {
    await withRollback(async (tx) => {
      const { id } = await auction.bidders.create(tx, maker(), { kind: "person", name: "ก" });
      await expectCode(auction.bidders.anonymize(tx, maker(), id, "เหตุผล"), "FORBIDDEN");
      await expectCode(auction.bidders.anonymize(tx, FINANCE, id, "  "), "REASON_REQUIRED");
    });
  });
});
