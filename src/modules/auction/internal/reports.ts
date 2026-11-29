import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { nameOnRecord } from "@/modules/parties";
import { figuresOf, lineAmount } from "./balance";
import { toDay } from "./days";
import { AuctionError } from "./errors";
import { seasonOf } from "./season";

export type ReportGroup = {
  key: string;
  label: string;
  count: number;
  sales: string;
  paid: string;
  outstanding: string;
  average: string;
};

export type SalesReport = {
  /** null = ทุกซีซัน จัดกลุ่มเป็นเดือน ถ้ามีค่าจัดกลุ่มเป็นวันในเดือนนั้น */
  season: string | null;
  seasons: { key: string; label: string }[];
  groups: ReportGroup[];
  statuses: { cash: number; installment: number; settled: number };
  topProducts: { name: string; quantity: number; revenue: string }[];
  topBidders: { name: string; count: number; total: string }[];
  /** กำไรประมาณการจากต้นทุนที่คัดลอกตอนขาย ไม่ใช่รายการในสมุดรายวัน */
  profit: { revenue: string; cost: string; profit: string };
};

const money = (value: Decimal) => toDb(value);
const average = (total: Decimal, count: number) => (count === 0 ? "0.00" : money(total.div(count)));

/**
 * รายงานยอดขาย สถานะ สินค้าขายดี ผู้ประมูลยอดสูง และกำไร
 * นับเฉพาะยอดขายปกติที่ Post แล้วและไม่ถูกกลับรายการ ยอดยกมาไม่เข้า
 * ผู้ไม่มี report.view ได้ NOT_FOUND
 */
export async function summary(tx: Tx, actor: Actor, f: { season?: string } = {}): Promise<SalesReport> {
  if (!can(actor, "report.view")) throw new AuctionError("NOT_FOUND", "Sales report not found");

  const sales = await tx.auctionSale.findMany({
    where: { kind: "sale", postedAt: { not: null } },
    include: {
      items: true,
      event: { select: { heldOn: true } },
      party: { select: { name: true } },
    },
  });
  const figures = await figuresOf(tx, sales.map((sale) => sale.id));

  const live = sales.flatMap((sale) => {
    const figure = figures.get(sale.id);
    const day = toDay(sale.event?.heldOn ?? null);
    if (!figure || figure.reversed || !day) return [];
    return [{ sale, figure, day, season: seasonOf(day) }];
  });

  const seasons = [...new Map(live.map((row) => [row.season.key, row.season])).values()].sort((a, b) => a.key.localeCompare(b.key));
  const rows = f.season ? live.filter((row) => row.season.key === f.season) : live;

  const buckets = new Map<string, { label: string; count: number; sales: Decimal; paid: Decimal; outstanding: Decimal }>();
  const products = new Map<string, { name: string; quantity: number; revenue: Decimal }>();
  const bidders = new Map<string, { name: string; count: number; total: Decimal }>();
  const statuses = { cash: 0, installment: 0, settled: 0 };
  let revenue = new Decimal(0);
  let cost = new Decimal(0);

  for (const row of rows) {
    const groupKey = f.season ? row.day : row.season.key;
    const groupLabel = f.season ? row.day : row.season.label;
    const bucket = buckets.get(groupKey) ?? { label: groupLabel, count: 0, sales: new Decimal(0), paid: new Decimal(0), outstanding: new Decimal(0) };
    bucket.count += 1;
    bucket.sales = bucket.sales.plus(row.figure.total);
    bucket.paid = bucket.paid.plus(row.figure.paid);
    bucket.outstanding = bucket.outstanding.plus(row.figure.outstanding);
    buckets.set(groupKey, bucket);

    if (row.sale.settlement === "cash" && row.figure.outstanding.lte(0)) statuses.cash += 1;
    else if (row.sale.settlement === "installment" && row.figure.outstanding.gt(0)) statuses.installment += 1;
    else if (row.sale.settlement === "installment" && row.figure.outstanding.lte(0)) statuses.settled += 1;

    const label = nameOnRecord(row.sale.postedAt, row.sale.partyName, row.sale.party.name);
    const bidder = bidders.get(row.sale.partyId) ?? { name: label, count: 0, total: new Decimal(0) };
    bidder.count += 1;
    bidder.total = bidder.total.plus(row.figure.total);
    bidders.set(row.sale.partyId, bidder);

    for (const item of row.sale.items) {
      const line = lineAmount(item.price, item.quantity);
      const itemCost = lineAmount(item.cost, item.quantity);
      revenue = revenue.plus(line);
      cost = cost.plus(itemCost);
      const key = item.productId ?? item.description;
      const product = products.get(key) ?? { name: item.description, quantity: 0, revenue: new Decimal(0) };
      product.quantity += item.quantity;
      product.revenue = product.revenue.plus(line);
      products.set(key, product);
    }
  }

  const groups = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      count: bucket.count,
      sales: money(bucket.sales),
      paid: money(bucket.paid),
      outstanding: money(bucket.outstanding),
      average: average(bucket.sales, bucket.count),
    }));

  return {
    season: f.season ?? null,
    seasons,
    groups,
    statuses,
    topProducts: [...products.values()]
      .sort((a, b) => b.revenue.cmp(a.revenue))
      .slice(0, 10)
      .map((row) => ({ name: row.name, quantity: row.quantity, revenue: money(row.revenue) })),
    topBidders: [...bidders.values()]
      .sort((a, b) => b.total.cmp(a.total))
      .slice(0, 10)
      .map((row) => ({ name: row.name, count: row.count, total: money(row.total) })),
    profit: { revenue: money(revenue), cost: money(cost), profit: money(revenue.minus(cost)) },
  };
}
