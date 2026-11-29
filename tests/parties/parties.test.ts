import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction } from "@/modules/auction";
import { donation } from "@/modules/donations";
import { list as listAudit } from "@/modules/audit";
import { PartyError, party } from "@/modules/parties";
import type { PartyErrorCode } from "@/modules/parties";
import { disconnect, withRollback } from "../helpers/db";
import { auctionWorld, postedSale } from "../helpers/auction";
import { checker, maker, world } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

afterAll(async () => {
  await disconnect();
});

const fails = async (promise: Promise<unknown>, code: PartyErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(PartyError);
  expect((error as PartyError).code).toBe(code);
};

async function gift(tx: Tx, by: ReturnType<typeof maker>, partyId: string, accountId: string) {
  const { id } = await donation.createDraft(tx, by);
  await donation.saveDraft(tx, by, id, { donorId: partyId, amount: "100.00", method: "cash", financialAccountId: accountId });
  await donation.act(tx, by, id, "submit");
  await donation.act(tx, checker(), id, "review");
  return id;
}

describe("parties", () => {
  it("issues a PTY code to a maker and refuses an empty name or a person without permission", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id, code } = await party.create(tx, by, { kind: "company", name: "ร้านทองดี", phone: "0811111111", address: "ตลาด", note: "ประจำ" });
      expect(code).toMatch(/^PTY-\d{4}-\d{4}$/);
      expect(await party.get(tx, by, id)).toMatchObject({ code, kind: "company", name: "ร้านทองดี", phone: "0811111111", address: "ตลาด", bidder: false, donor: false });
      const rows = await listAudit(tx, { entityType: "party", entityId: id });
      expect(JSON.stringify(rows)).not.toContain("ร้านทองดี");
      expect(JSON.stringify(rows)).not.toContain("0811111111");
      await fails(party.create(tx, by, { kind: "person", name: " " }), "INCOMPLETE");
      await fails(party.create(tx, checker(), { kind: "person", name: "ไม่มีสิทธิ์" }), "FORBIDDEN");
    });
  });

  it("clears personal fields without storing them, and blocks later edits", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await party.create(tx, by, { kind: "person", name: "สมชาย นามสมมติ", phone: "0877777777", address: "ซอย 1", note: "ลับ" });
      await fails(party.anonymize(tx, by, id, "เหตุผล"), "FORBIDDEN");
      await fails(party.anonymize(tx, FINANCE, id, "  "), "REASON_REQUIRED");
      await party.anonymize(tx, FINANCE, id, "ขอลบข้อมูล");
      expect(await party.get(tx, by, id)).toMatchObject({ name: "ผู้ประมูลที่ลบข้อมูลแล้ว", phone: null, address: null, note: null, anonymized: true });
      const rows = await listAudit(tx, { entityType: "party", entityId: id });
      expect(JSON.stringify(rows)).not.toContain("สมชาย");
      expect(JSON.stringify(rows)).not.toContain("0877777777");
      expect(JSON.stringify(rows)).not.toContain("ซอย 1");
      await fails(party.update(tx, by, id, { name: "ตั้งชื่อใหม่" }), "INVALID");
      const { id: eventId } = await auction.events.create(tx, by, { name: "รอบทดสอบ", heldOn: "2026-11-01" });
      await expect(auction.sales.createDraft(tx, by, { eventId, bidderId: id })).rejects.toMatchObject({ code: "INVALID" });
    });
  });

  it("lets one person be both a bidder and a donor, and keeps the posted names after anonymize", async () => {
    await withRollback(async (tx) => {
      const w = await auctionWorld(tx);
      const funds = await world(tx);
      const saleId = await postedSale(tx, w, "700.00");
      const giftId = await gift(tx, w.maker, w.bidderId, funds.financialAccountId);
      const before = await party.get(tx, w.maker, w.bidderId);
      expect(before).toMatchObject({ bidder: true, donor: true });
      await party.anonymize(tx, FINANCE, w.bidderId, "ขอลบข้อมูล");
      expect((await auction.sales.get(tx, w.maker, saleId)).bidderName).toBe("คุณสมชาย ใจดี");
      expect((await donation.get(tx, w.maker, giftId)).donorName).toBe("คุณสมชาย ใจดี");
      await fails(party.remove(tx, w.maker, w.bidderId), "PARTY_IN_USE");
    });
  });

  it("deletes a person who has no sale and no donation", async () => {
    await withRollback(async (tx) => {
      const by = maker();
      const { id } = await party.create(tx, by, { kind: "person", name: "ยังไม่ถูกใช้" });
      await party.remove(tx, by, id);
      await fails(party.get(tx, by, id), "NOT_FOUND");
    });
  });
});
