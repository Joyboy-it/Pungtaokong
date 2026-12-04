// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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

import AuctionHomePage from "@/app/(app)/app/(guarded)/auction/page";
import { prisma } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { actor, maker } from "../helpers/expenses";
import { auctionWorld, postedSale } from "../helpers/auction";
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

afterAll(async () => {
  await disconnect();
});
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

async function renderAs(viewer: Actor, show: (w: AuctionWorld, tx: Tx) => Promise<React.ReactElement> | React.ReactElement) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    render(await show(w, tx));
  });
}

describe("auction home page", () => {
  it("tells someone without income permission that they may not view, and hides the data", async () => {
    mocks.requireActor.mockResolvedValue(actor(["system_admin"]));
    render(await AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("lists the latest sales for a maker, with auction shortcuts and a single 'ขายประมูล' action", async () => {
    let saleId = "";
    await renderAs(maker(), async (w, tx) => {
      saleId = await postedSale(tx, w);
      return AuctionHomePage({ searchParams: Promise.resolve({}) });
    });
    expect(screen.getByRole("heading", { level: 1, name: "ประมูล" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "ยอดขายล่าสุด" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/app");
    expect(screen.getByRole("link", { name: /คุณสมชาย ใจดี/ }).getAttribute("href")).toBe(`/app/auction/sales/${saleId}`);
    expect(screen.getByRole("link", { name: /ลูกหนี้ค้างชำระ/ }).getAttribute("href")).toBe("/app/auction/receivables");
    expect(screen.queryByRole("link", { name: /เช็คที่รอเรียกเก็บ/ })).toBeNull();
    expect(screen.getByRole("link", { name: /สินค้า/ }).getAttribute("href")).toBe("/app/auction/products");
    expect(screen.getByRole("link", { name: "ขายประมูล" }).getAttribute("href")).toBe("/app/auction/sales/new");
    expect(screen.queryByRole("link", { name: /รอบประมูล/ })).toBeNull();
    expect(screen.getByRole("link", { name: /ยอดขายยกมา/ }).getAttribute("href")).toBe("/app/auction/sales/opening/new");
    expect(screen.queryByRole("link", { name: /บุคคลภายนอก/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^บริจาค/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /รายงานการขาย/ })).toBeNull();
  });

  it("says there are no sales yet instead of showing an empty table", async () => {
    await renderAs(maker(), () => AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/ยังไม่มียอดขาย/)).toBeTruthy();
  });

  it("offers the sales report to a reader and hides the recording actions", async () => {
    await renderAs(actor(["board"]), () => AuctionHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: /รายงานการขาย/ }).getAttribute("href")).toBe("/app/auction/reports");
    expect(screen.queryByRole("link", { name: "ขายประมูล" })).toBeNull();
    expect(screen.queryByRole("link", { name: /ยอดขายยกมา/ })).toBeNull();
  });
});
