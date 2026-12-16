import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { list as listAudit } from "@/modules/audit";
import { auctionWorld, catalogProduct, postedSale } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, tempDocumentStorage } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const fails = async (promise: Promise<unknown>, code: AuctionErrorCode) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AuctionError);
  expect((error as AuctionError).code).toBe(code);
};

describe("auction products", () => {
  it("creates, finds and deactivates a product without treating it as a financial record", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const id = await catalogProduct(tx, w.maker, { name: "แจกันโบราณ", location: "อยุธยา", salePrice: "15000.00", cost: "10000.00", stockQty: 5 });
      const row = await auction.products.get(tx, w.maker, id);
      expect(row).toMatchObject({ name: "แจกันโบราณ", location: "อยุธยา", salePrice: "15000.00", cost: "10000.00", stockQty: 5, unit: "องค์", status: "active" });

      await auction.products.update(tx, w.maker, id, { status: "inactive" });
      expect((await auction.products.get(tx, w.maker, id)).status).toBe("inactive");
      const found = await auction.products.list(tx, w.maker, { q: "อยุธยา" });
      expect(found.rows.map((item) => item.id)).toContain(id);
      expect(found.counts.all).toBeGreaterThanOrEqual(1);
      expect(found.counts.active).toBe(found.counts.all - found.counts.inactive);
      await fails(auction.products.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
    }));

  it("assigns the next P number when the code is left out", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const first = await auction.products.create(tx, w.maker, { name: "ของหนึ่ง", salePrice: "1.00" });
      const second = await auction.products.create(tx, w.maker, { name: "ของสอง", salePrice: "1.00" });
      expect(first.code).toMatch(/^P\d{3,}$/);
      expect(Number(second.code.slice(1))).toBe(Number(first.code.slice(1)) + 1);
    }));

  it("lists every active product without paging and leaves out the inactive ones", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const kept = await catalogProduct(tx, w.maker, { name: "ใช้งานอยู่" });
      const off = await catalogProduct(tx, w.maker, { name: "เลิกขาย" });
      await auction.products.update(tx, w.maker, off, { status: "inactive" });
      const rows = await auction.products.listActive(tx, w.maker);
      const ids = rows.map((row) => row.id);
      expect(ids).toContain(kept);
      expect(ids).not.toContain(off);
      expect(rows.every((row) => row.status === "active")).toBe(true);
      await fails(auction.products.listActive(tx, actor(["system_admin"])), "NOT_FOUND");
    }));

  it("lists each used for value once, sorted, for the product form suggestions", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      await catalogProduct(tx, w.maker, { name: "ของ ก", location: "ทดสอบ-ข" });
      await catalogProduct(tx, w.maker, { name: "ของ ข", location: "ทดสอบ-ข" });
      await catalogProduct(tx, w.maker, { name: "ของ ค", location: "ทดสอบ-ก" });
      await catalogProduct(tx, w.maker, { name: "ของ ง" });
      const values = await auction.products.locations(tx, w.maker);
      expect(values.filter((value) => value === "ทดสอบ-ข")).toHaveLength(1);
      expect(values.indexOf("ทดสอบ-ก")).toBeGreaterThanOrEqual(0);
      expect(values.indexOf("ทดสอบ-ก")).toBeLessThan(values.indexOf("ทดสอบ-ข"));
      expect(values.every((value) => value.trim() !== "")).toBe(true);
      await fails(auction.products.locations(tx, actor(["system_admin"])), "NOT_FOUND");
    }));

  it("ranks active products by how often they were put on sale lines and leaves out inactive ones", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const often = await catalogProduct(tx, w.maker, { name: "ขายบ่อย" });
      const seldom = await catalogProduct(tx, w.maker, { name: "ขายนานๆ ครั้ง" });
      const off = await catalogProduct(tx, w.maker, { name: "เลิกขายแล้ว" });
      const { id: draft } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await auction.sales.saveDraft(tx, w.maker, draft, {
        items: [
          { productId: often, price: "10.00", quantity: 1 },
          { productId: often, price: "10.00", quantity: 1 },
          { productId: often, price: "10.00", quantity: 1 },
          { productId: seldom, price: "10.00", quantity: 1 },
          { productId: off, price: "10.00", quantity: 1 },
          { productId: off, price: "10.00", quantity: 1 },
        ],
      });
      await auction.products.update(tx, w.maker, off, { status: "inactive" });
      const ids = await auction.products.popularIds(tx, w.maker, 1000);
      expect(ids).toContain(often);
      expect(ids).toContain(seldom);
      expect(ids).not.toContain(off);
      expect(ids.indexOf(often)).toBeLessThan(ids.indexOf(seldom));
      expect(await auction.products.popularIds(tx, w.maker, 1)).toHaveLength(1);
      await fails(auction.products.popularIds(tx, actor(["system_admin"])), "NOT_FOUND");
    }));

  it("rejects a duplicate code and deletes only a product that no sale uses", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const id = await catalogProduct(tx, w.maker, { name: "พระเครื่อง" });
      const code = (await auction.products.get(tx, w.maker, id)).code;
      await fails(auction.products.create(tx, w.maker, { code, name: "ซ้ำ", salePrice: "1.00" }), "PRODUCT_CODE_TAKEN");

      await postedSale(tx, w);
      const used = await catalogProduct(tx, w.maker);
      const saleId = await (async () => {
        const { id: draft } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
        await auction.sales.saveDraft(tx, w.maker, draft, { items: [{ productId: used, price: "20.00", quantity: 1 }] });
        return draft;
      })();
      expect(saleId).toBeTruthy();
      await fails(auction.products.remove(tx, w.maker, used), "PRODUCT_IN_USE");
      await auction.products.remove(tx, w.maker, id);
      await fails(auction.products.get(tx, w.maker, id), "NOT_FOUND");
    }));
});

describe("auction product photo", () => {
  const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);

  it("sets, replaces and removes one photo per product, shows it as a version and audits each change", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const id = await catalogProduct(tx, w.maker, { name: "พระบูชา" });
      expect((await auction.products.get(tx, w.maker, id)).photoVersion).toBeNull();
      await fails(auction.products.openPhoto(tx, w.maker, id), "NOT_FOUND");

      const first = await auction.products.setPhoto(tx, w.maker, id, { bytes: JPEG });
      expect((await auction.products.get(tx, w.maker, id)).photoVersion).toBe(first.version);
      const opened = await auction.products.openPhoto(tx, w.maker, id);
      expect(opened.mime).toBe("image/jpeg");
      expect(Array.from(opened.bytes)).toEqual(Array.from(JPEG));

      const second = await auction.products.setPhoto(tx, w.maker, id, { bytes: PNG });
      expect(second.version).not.toBe(first.version);
      expect((await auction.products.openPhoto(tx, w.maker, id)).mime).toBe("image/png");
      expect((await auction.products.list(tx, w.maker, { q: "พระบูชา" })).rows.find((row) => row.id === id)?.photoVersion).toBe(second.version);
      expect((await auction.products.listActive(tx, w.maker)).find((row) => row.id === id)?.photoVersion).toBe(second.version);

      await auction.products.removePhoto(tx, w.maker, id);
      expect((await auction.products.get(tx, w.maker, id)).photoVersion).toBeNull();
      await auction.products.removePhoto(tx, w.maker, id);

      const audit = await listAudit(tx, { entityType: "auction_product", entityId: id });
      expect(audit.map((entry) => entry.action)).toEqual(["create", "photo_set", "photo_set", "photo_remove"]);
    }));

  it("accepts only JPEG or PNG within the size limit, and only from a maker; a viewer may open it", () =>
    withRollback(async (tx: Tx) => {
      const w = await auctionWorld(tx);
      const id = await catalogProduct(tx, w.maker);
      const pdf = new TextEncoder().encode("%PDF-1.4\nx");
      await expect(auction.products.setPhoto(tx, w.maker, id, { bytes: pdf })).rejects.toMatchObject({ code: "INVALID_TYPE" });
      await expect(auction.products.setPhoto(tx, w.maker, id, { bytes: new Uint8Array() })).rejects.toMatchObject({ code: "EMPTY" });
      expect((await auction.products.get(tx, w.maker, id)).photoVersion).toBeNull();

      await fails(auction.products.setPhoto(tx, actor(["checker"]), id, { bytes: JPEG }), "FORBIDDEN");
      await fails(auction.products.removePhoto(tx, actor(["checker"]), id), "FORBIDDEN");
      await fails(auction.products.setPhoto(tx, w.maker, "00000000-0000-4000-8000-000000000000", { bytes: JPEG }), "NOT_FOUND");

      await auction.products.setPhoto(tx, w.maker, id, { bytes: JPEG });
      expect((await auction.products.openPhoto(tx, actor(["checker"]), id)).mime).toBe("image/jpeg");
      await fails(auction.products.openPhoto(tx, actor(["system_admin"]), id), "NOT_FOUND");
    }));
});
