import { afterAll, describe, expect, it } from "vitest";
import { auction } from "@/modules/auction";
import { seasonOf } from "@/modules/auction/internal/season";
import { auctionWorld, catalogProduct, draftSale, postedOpeningSale, postedSale } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, maker } from "../helpers/expenses";

afterAll(async () => {
  await disconnect();
});

describe("auction sales reports", () => {
  it("groups posted sales by season, splits the three statuses, and keeps profit on the snapshotted cost", () =>
    withRollback(async (tx) => {
      const w = await auctionWorld(tx);
      const season = seasonOf(w.eventDate);
      expect(season.label).toMatch(/^\S+ \d{4}$/);

      await postedSale(tx, w, "100.00");
      const productId = await catalogProduct(tx, w.maker, { name: "แจกัน", cost: "30.00", salePrice: "80.00" });
      const { id: cashId } = await auction.sales.createDraft(tx, w.maker, { heldOn: w.eventDate, bidderId: w.bidderId });
      await auction.sales.saveDraft(tx, w.maker, cashId, {
        items: [{ productId, price: "80.00", quantity: 2, note: "มีตำหนิ" }],
        settlement: "cash",
        cashAccountId: w.financialAccountId,
      });
      await auction.sales.act(tx, w.maker, cashId, "submit");
      await auction.sales.act(tx, checker(), cashId, "review");

      const paidOff = await postedSale(tx, w, "50.00");
      const { id: paymentId } = await auction.payments.createDraft(tx, w.maker, { saleId: paidOff });
      await auction.payments.saveDraft(tx, w.maker, paymentId, {
        amount: "50.00",
        paidOn: w.eventDate,
        method: "cash",
        financialAccountId: w.financialAccountId,
      });
      await auction.payments.act(tx, w.maker, paymentId, "submit");
      await auction.payments.act(tx, checker(), paymentId, "review");

      await postedOpeningSale(tx, w, { amount: "999.00" });
      await draftSale(tx, w, "5.00");

      const report = await auction.reports.summary(tx, checker());
      expect(report.seasons.map((row) => row.key)).toContain(season.key);
      const group = report.groups.find((row) => row.key === season.key);
      expect(group).toMatchObject({ count: 3, sales: "310.00", paid: "210.00", outstanding: "100.00" });
      expect(report.statuses).toEqual({ cash: 1, installment: 1, settled: 1 });
      expect(report.topProducts.find((row) => row.name === "แจกัน")).toEqual({ name: "แจกัน", quantity: 2, revenue: "160.00" });
      expect(report.topBidders[0]).toMatchObject({ name: "คุณสมชาย ใจดี", count: 3, total: "310.00" });
      expect(report.profit).toEqual({ revenue: "310.00", cost: "60.00", profit: "250.00" });

      const day = await auction.reports.summary(tx, actor(["board"]), { season: season.key });
      expect(day.groups.map((row) => row.key)).toEqual([w.eventDate]);

      await auction.products.update(tx, w.maker, productId, { cost: "1.00" });
      expect((await auction.reports.summary(tx, checker())).profit.cost).toBe("60.00");
      await expect(auction.reports.summary(tx, maker())).rejects.toMatchObject({ code: "NOT_FOUND" });
    }));
});
