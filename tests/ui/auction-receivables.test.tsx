// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: mocks.withTransaction,
}));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));

import ReceivablesPage from "@/app/(app)/app/(guarded)/auction/receivables/page";
import { prisma } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { actor, checker, daysAgo, tempDocumentStorage, today } from "../helpers/expenses";
import { auctionWorld, paidPayment, postedOpeningSale, postedSale, postedSaleDue, postedWriteOff } from "../helpers/auction";
import type { AuctionWorld } from "../helpers/auction";

class RolledBack extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw new RolledBack();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

tempDocumentStorage();
afterAll(async () => {
  await disconnect();
});
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

const plusDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** หนึ่งผู้ประมูลมีหนี้ครบสี่กลุ่ม: ยังไม่ครบกำหนด 1,000 · 1–7 วัน 2,000 · 8–15 วัน (ยกมา) 30,000 · เกิน 60 วัน (ยกมา) 4,000 */
async function seed(w: AuctionWorld, tx: Tx) {
  await postedSaleDue(tx, w, "1000.00", plusDays(today(), 5));
  await postedSaleDue(tx, w, "2000.00", daysAgo(3));
  await postedOpeningSale(tx, w, { amount: "30000.00", asOf: daysAgo(40), dueOn: daysAgo(10) });
  await postedOpeningSale(tx, w, { amount: "4000.00", asOf: daysAgo(120), dueOn: daysAgo(70) });
}

async function show(
  viewer: (w: AuctionWorld) => Actor,
  query: { bucket?: string; bidder?: (w: AuctionWorld) => string } = {},
  setup: (w: AuctionWorld, tx: Tx) => Promise<void> = seed,
) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    await setup(w, tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(
      await ReceivablesPage({
        searchParams: Promise.resolve({ ...(query.bucket ? { bucket: query.bucket } : {}), ...(query.bidder ? { bidder: query.bidder(w) } : {}) }),
      }),
    );
  });
}

const chip = (name: RegExp) => screen.getByRole("link", { name });

describe("receivables page", () => {
  it("shows the total and every aging bucket with its amount, each chip carrying words", async () => {
    await show((w) => w.maker);
    expect(screen.getByText("ยอดค้างรวม 37,000.00 บาท")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "กรองตามอายุหนี้" });
    expect(within(nav).getAllByRole("link")).toHaveLength(7);
    expect(chip(/^ทั้งหมด 37,000\.00 บาท/).getAttribute("aria-current")).toBe("true");
    expect(chip(/^ยังไม่ครบกำหนด 1,000\.00 บาท/)).toBeTruthy();
    expect(chip(/^เกินกำหนด 1–7 วัน 2,000\.00 บาท/)).toBeTruthy();
    expect(chip(/^เกินกำหนด 8–15 วัน 30,000\.00 บาท/)).toBeTruthy();
    expect(chip(/^เกินกำหนด 16–30 วัน 0\.00 บาท/)).toBeTruthy();
    expect(chip(/^เกินกำหนด 31–60 วัน 0\.00 บาท/)).toBeTruthy();
    expect(chip(/^เกินกำหนดมากกว่า 60 วัน 4,000\.00 บาท/)).toBeTruthy();
  });

  it("lists the debts as a table with column headers, most overdue first, linking to each sale", async () => {
    await show((w) => w.maker);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "ผู้ประมูล",
      "วันที่ประมูล",
      "ครบกำหนด",
      "อายุหนี้",
      "ยอดค้าง",
      "ติดตามล่าสุด",
    ]);
    const rows = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => within(r).getAllByRole("cell")[4].textContent)).toEqual([
      "4,000.00 บาท",
      "30,000.00 บาท",
      "2,000.00 บาท",
      "1,000.00 บาท",
    ]);
    expect(within(rows[0]).getByRole("link", { name: "คุณสมชาย ใจดี" }).getAttribute("href")).toMatch(/^\/app\/auction\/sales\/[0-9a-f-]{36}$/);
    expect(rows[0].textContent).toContain("ยอดขายยกมา");
    expect(within(rows[2]).getAllByRole("cell")[1].textContent).not.toMatch(/ยอดขายยกมา|ไม่ทราบ/);
    expect(within(rows[0]).getAllByRole("cell")[3].textContent).toContain("เกินกำหนดมากกว่า 60 วัน");
    expect(within(rows[3]).getAllByRole("cell")[3].textContent).toContain("ยังไม่ครบกำหนด");
    expect(within(rows[3]).getAllByRole("cell")[3].textContent).toContain("อีก 5 วันจึงครบกำหนด");
  });

  it("filters to one bucket but still shows every bucket's amount", async () => {
    await show((w) => w.maker, { bucket: "d1_7" });
    expect(screen.getByText("ยอดค้างรวม 37,000.00 บาท")).toBeTruthy();
    expect(chip(/^เกินกำหนด 1–7 วัน/).getAttribute("aria-current")).toBe("true");
    expect(chip(/^ทั้งหมด/).getAttribute("aria-current")).toBeNull();
    const rows = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("2,000.00 บาท");
  });

  it("ignores an unknown bucket value instead of failing", async () => {
    await show((w) => w.maker, { bucket: "bogus" });
    expect(within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row")).toHaveLength(4);
  });

  it("filters by bidder and offers a way back to all bidders", async () => {
    await show(
      (w) => w.maker,
      { bidder: (w) => w.bidderId },
    );
    expect(screen.getByText("เฉพาะผู้ประมูล คุณสมชาย ใจดี")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดูทุกผู้ประมูล" }).getAttribute("href")).toBe("/app/auction/receivables");
    expect(chip(/^ทั้งหมด/).getAttribute("href")).toMatch(/^\/app\/auction\/receivables\?bidder=[0-9a-f-]{36}$/);
  });

  it("shows an empty message with a filter, and a different one with none", async () => {
    await show((w) => w.maker, { bucket: "d16_30" });
    expect(screen.getByText("ไม่มีลูกหนี้ตามตัวกรองนี้")).toBeTruthy();
    cleanup();
    await show((w) => w.maker, {}, async () => undefined);
    expect(screen.getByText("ไม่มีลูกหนี้ค้างชำระ")).toBeTruthy();
    expect(screen.getByText("ยอดค้างรวม 0.00 บาท")).toBeTruthy();
  });

  it("leaves out sales with nothing outstanding (fully written off or paid)", async () => {
    await show((w) => w.maker, {}, async (w, tx) => {
      await postedWriteOff(tx, w, await postedSale(tx, w, "500.00"), "500.00");
      await paidPayment(tx, w, await postedSale(tx, w, "700.00"), { amount: "700.00" });
      await seed(w, tx);
    });
    expect(screen.getByText("ยอดค้างรวม 37,000.00 บาท")).toBeTruthy();
    expect(within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row")).toHaveLength(4);
  });

  it("counts a partly paid sale only for what is still owed", async () => {
    await show((w) => w.maker, {}, async (w, tx) => {
      await paidPayment(tx, w, await postedSale(tx, w, "5000.00"), { amount: "1500.00" });
    });
    expect(screen.getByText("ยอดค้างรวม 3,500.00 บาท")).toBeTruthy();
  });

  it("shows a checker (who can review) the same debts", async () => {
    await show(() => checker());
    expect(screen.getByText("ยอดค้างรวม 37,000.00 บาท")).toBeTruthy();
  });

  it("shows the no-permission banner and reads nothing for someone without income permission", async () => {
    mocks.requireActor.mockResolvedValue(actor(["system_admin"]));
    render(await ReceivablesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });
});
