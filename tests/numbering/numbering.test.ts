import { afterAll, describe, expect, it } from "vitest";
import { withTransaction } from "@/lib/db";
import { numbering } from "@/modules/numbering";
import type { DocType } from "@/modules/numbering";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const atYear = (year: number, month = 6, day = 15, hourUtc = 6) =>
  new Date(Date.UTC(year, month - 1, day, hourUtc, 0, 0));

describe("numbering.next", () => {
  it("formats as PREFIX-YYYY-NNNN", async () => {
    await withRollback(async (tx) => {
      const issued = await numbering.next(tx, "EXP", atYear(2090));
      expect(issued).toEqual({ number: "EXP-2090-0001", year: 2090, seq: 1 });
    });
  });

  it("issues bidder codes as BID-YYYY-NNNN separately from auction event numbers", async () => {
    await withRollback(async (tx) => {
      const bidder = await numbering.next(tx, "BID", atYear(2090));
      const event = await numbering.next(tx, "AUC", atYear(2090));
      expect(bidder).toEqual({ number: "BID-2090-0001", year: 2090, seq: 1 });
      expect(event.number).toBe("AUC-2090-0001");
    });
  });

  it("increments per type and year independently", async () => {
    await withRollback(async (tx) => {
      const first = await numbering.next(tx, "EXP", atYear(2090));
      const second = await numbering.next(tx, "EXP", atYear(2090));
      const otherType = await numbering.next(tx, "AUC", atYear(2090));
      const otherYear = await numbering.next(tx, "EXP", atYear(2091));
      expect(first.seq).toBe(1);
      expect(second).toMatchObject({ number: "EXP-2090-0002", seq: 2 });
      expect(otherType).toMatchObject({ number: "AUC-2090-0001", seq: 1 });
      expect(otherYear).toMatchObject({ number: "EXP-2091-0001", seq: 1 });
    });
  });

  it("uses the Bangkok year at the new-year boundary", async () => {
    await withRollback(async (tx) => {
      const beforeMidnight = await numbering.next(tx, "DON", new Date("2090-12-31T16:59:59Z"));
      const atMidnight = await numbering.next(tx, "DON", new Date("2090-12-31T17:00:00Z"));
      expect(beforeMidnight).toMatchObject({ number: "DON-2090-0001", year: 2090 });
      expect(atMidnight).toMatchObject({ number: "DON-2091-0001", year: 2091 });
    });
  });

  it("a rolled-back transaction does not consume a number", async () => {
    const at = atYear(2092);
    let issued: number | undefined;
    await expect(
      withTransaction(async (tx) => {
        issued = (await numbering.next(tx, "PAY", at)).seq;
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");

    await withRollback(async (tx) => {
      const second = await numbering.next(tx, "PAY", at);
      expect(second.seq).toBe(issued);
      expect(second.number).toBe("PAY-2092-0001");
    });
  });

  it("20 concurrent transactions get 1..20 with no duplicates or gaps", async () => {
    const year = 10000 + (Date.now() % 80000);
    const at = atYear(year);
    const docType: DocType = "TRF";
    const issued = await Promise.all(
      Array.from({ length: 20 }, () => withTransaction((tx) => numbering.next(tx, docType, at))),
    );
    const seqs = issued.map((item) => item.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    expect(new Set(issued.map((item) => item.number)).size).toBe(20);
    await withTransaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM doc_counters WHERE doc_type = ${docType} AND year = ${year}`;
    });
  });
});
