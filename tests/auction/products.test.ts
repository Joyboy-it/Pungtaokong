import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { auctionWorld, catalogProduct, postedSale } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor } from "../helpers/expenses";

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
