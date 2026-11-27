import type Decimal from "decimal.js";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { auction } from "@/modules/auction";
import { ledger } from "@/modules/ledger";
import {
  auctionWorld,
  clearedCheque,
  draftSale,
  paidPayment,
  postReversal,
  postedWriteOff,
  receivedCheque,
} from "../helpers/auction";
import type { AuctionWorld } from "../helpers/auction";
import { disconnect, withRollback } from "../helpers/db";
import { checker, daysAgo, tempDocumentStorage, today } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

/** ยอดสุทธิของบัญชีแยกประเภท (เดบิต − เครดิต) เฉพาะที่เกิดจากสถานการณ์ในเทสนี้ เทียบกับก่อนเริ่ม */
async function snapshot(tx: Tx, w: AuctionWorld) {
  const read = async (accountKey: string, financialAccountId?: string): Promise<Decimal> =>
    ledger.balanceOf(tx, { accountKey, ...(financialAccountId ? { financialAccountId } : {}) });
  return {
    cash: await read("CASH", w.financialAccountId),
    bank: await read("BANK", w.bankAccountId),
    receivable: await read("AUCTION_RECEIVABLE"),
    revenue: await read("AUCTION_REVENUE"),
    chequePending: await read("CHEQUE_PENDING"),
    badDebt: await read("BAD_DEBT_EXPENSE"),
  };
}

type Snapshot = Awaited<ReturnType<typeof snapshot>>;

const change = (after: Snapshot, before: Snapshot): Record<keyof Snapshot, string> =>
  Object.fromEntries(
    (Object.keys(after) as (keyof Snapshot)[]).map((key) => [key, after[key].minus(before[key]).toFixed(2)]),
  ) as Record<keyof Snapshot, string>;

/** ทุก entry ที่เกิดจากรายการเหล่านี้ (และ entry กลับรายการของมัน) ต้องเดบิตเท่าเครดิต */
async function assertBalanced(tx: Tx, sourceIds: string[]) {
  const entries = await tx.journalEntry.findMany({
    where: { OR: [{ sourceId: { in: sourceIds } }, { reverses: { sourceId: { in: sourceIds } } }] },
    include: { lines: true },
  });
  expect(entries.length).toBeGreaterThanOrEqual(sourceIds.length);
  for (const entry of entries) {
    const debit = entry.lines.reduce((sum, l) => sum + Number(l.debit), 0);
    const credit = entry.lines.reduce((sum, l) => sum + Number(l.credit), 0);
    expect(debit.toFixed(2), `entry ${entry.sourceType}`).toBe(credit.toFixed(2));
  }
}

describe("auction end to end", () => {
  it("sale 50,000 → cash 10,000 → transfer 20,000 → write-off 5,000 → cheque 15,000 cleared: receivable zero and the ledger agrees", () =>
    withRollback(async (tx) => {
      const w = await auctionWorld(tx);
      const before = await snapshot(tx, w);

      const saleId = await (async () => {
        const id = await draftSale(tx, w, "50000.00");
        await auction.sales.act(tx, w.maker, id, "submit");
        await auction.sales.act(tx, checker(), id, "review");
        return id;
      })();
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({
        receivable: "50000.00",
        revenue: "-50000.00",
      });

      const cash = await paidPayment(tx, w, saleId, { amount: "10000.00", method: "cash", paidOn: daysAgo(3) });
      const transfer = await paidPayment(tx, w, saleId, { amount: "20000.00", method: "transfer", paidOn: daysAgo(1) });
      expect((await auction.sales.get(tx, w.maker, saleId)).outstanding).toBe("20000.00");

      const writeOff = await postedWriteOff(tx, w, saleId, "5000.00");
      expect((await auction.sales.get(tx, w.maker, saleId)).outstanding).toBe("15000.00");

      const cheque = await (async () => {
        const paymentId = await paidPayment(tx, w, saleId, { amount: "15000.00", method: "cheque", paidOn: today() });
        const row = await tx.cheque.findFirstOrThrow({ where: { sourceType: "auction_payment", sourceId: paymentId } });
        return { paymentId, chequeId: row.id };
      })();
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({ chequePending: "15000.00", receivable: "0.00" });
      const clearing = await clearedCheque(tx, w, cheque.chequeId);

      const sale = await auction.sales.get(tx, w.maker, saleId);
      expect(sale).toMatchObject({ total: "50000.00", paid: "45000.00", writtenOff: "5000.00", outstanding: "0.00" });
      expect(await snapshot(tx, w).then((s) => change(s, before))).toEqual({
        cash: "10000.00",
        bank: "35000.00",
        receivable: "0.00",
        revenue: "-50000.00",
        chequePending: "0.00",
        badDebt: "5000.00",
      });
      expect((await auction.receivables.byBidder(tx, w.maker, w.bidderId)).total).toBe("0.00");
      expect((await auction.receivables.list(tx, w.maker)).rows.some((r) => r.saleId === saleId)).toBe(false);

      await assertBalanced(tx, [saleId, cash, transfer, writeOff, cheque.paymentId, clearing]);
    }));

  it("reversing a payment brings the debt back, and the receivable in the ledger matches the sales figures", () =>
    withRollback(async (tx) => {
      const w = await auctionWorld(tx);
      const before = await snapshot(tx, w);
      const id = await draftSale(tx, w, "50000.00");
      await auction.sales.act(tx, w.maker, id, "submit");
      await auction.sales.act(tx, checker(), id, "review");
      await paidPayment(tx, w, id, { amount: "10000.00", method: "cash" });
      const transfer = await paidPayment(tx, w, id, { amount: "20000.00", method: "transfer" });

      const { reversalId } = await auction.payments.requestReversal(tx, w.maker, transfer, "รับผิดผู้ประมูล");
      await postReversal(tx, reversalId, w.maker);

      const sale = await auction.sales.get(tx, w.maker, id);
      expect(sale).toMatchObject({ paid: "10000.00", outstanding: "40000.00" });
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({
        cash: "10000.00",
        bank: "0.00",
        receivable: "40000.00",
      });
      expect((await auction.receivables.byBidder(tx, w.maker, w.bidderId)).total).toBe("40000.00");
      await assertBalanced(tx, [id, transfer]);
    }));

  it("a bounced cheque (clearing reversed, then the receipt reversed) puts the money back on the debt", () =>
    withRollback(async (tx) => {
      const w = await auctionWorld(tx);
      const before = await snapshot(tx, w);
      const { saleId, paymentId, chequeId } = await receivedCheque(tx, w, { amount: "8000.00" });
      const clearingId = await clearedCheque(tx, w, chequeId);
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({ bank: "8000.00", chequePending: "0.00", receivable: "0.00" });

      const first = await auction.cheques.requestReversal(tx, w.maker, clearingId, "เช็คเด้ง");
      await postReversal(tx, first.reversalId, w.maker);
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({ bank: "0.00", chequePending: "8000.00" });

      const second = await auction.payments.requestReversal(tx, w.maker, paymentId, "เช็คเด้ง");
      await postReversal(tx, second.reversalId, w.maker);
      expect(await snapshot(tx, w).then((s) => change(s, before))).toMatchObject({
        bank: "0.00",
        chequePending: "0.00",
        receivable: "8000.00",
      });
      expect((await auction.sales.get(tx, w.maker, saleId)).outstanding).toBe("8000.00");
      await assertBalanced(tx, [saleId, paymentId, clearingId]);
    }));
});
