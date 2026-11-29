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
      await fails(auction.products.get(tx, actor(["system_admin"]), id), "NOT_FOUND");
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
        const { id: draft } = await auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId });
        await auction.sales.saveDraft(tx, w.maker, draft, { items: [{ productId: used, price: "20.00", quantity: 1 }] });
        return draft;
      })();
      expect(saleId).toBeTruthy();
      await fails(auction.products.remove(tx, w.maker, used), "PRODUCT_IN_USE");
      await auction.products.remove(tx, w.maker, id);
      await fails(auction.products.get(tx, w.maker, id), "NOT_FOUND");
    }));
});
