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
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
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

import QueuePage from "@/app/(app)/app/(guarded)/queue/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { approver, checker, tempDocumentStorage } from "../helpers/expenses";
import { auctionWorld, draftPayment, draftSale, postedSale } from "../helpers/auction";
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
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

async function renderQueue(viewer: Actor, seed: (tx: Tx, w: AuctionWorld) => Promise<void>) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    await seed(tx, w);
    render(await QueuePage());
  });
}

const section = (heading: RegExp) => screen.getByRole("heading", { name: heading }).closest("section") as HTMLElement;
const linkTo = (list: HTMLElement, href: string) => Array.from(list.querySelectorAll("a")).find((a) => a.getAttribute("href") === href);

describe("work queue page with auction records", () => {
  it("lists a submitted sale and a submitted payment for a checker, each linking to its own page", async () => {
    let saleId = "";
    let paymentId = "";
    await renderQueue(checker(), async (tx, w) => {
      saleId = await draftSale(tx, w);
      await auction.sales.act(tx, w.maker, saleId, "submit");
      const posted = await postedSale(tx, w, "20000.00");
      paymentId = await draftPayment(tx, w, posted);
      await auction.payments.act(tx, w.maker, paymentId, "submit");
    });
    const list = section(/^รอตรวจสอบ/);
    const saleRow = linkTo(list, `/app/auction/sales/${saleId}`);
    expect(saleRow?.textContent).toContain("ยอดขายประมูล");
    expect(saleRow?.textContent).toContain("ยอดขาย คุณสมชาย ใจดี");
    expect(saleRow?.textContent).toContain("50,000.00");
    const paymentRow = linkTo(list, `/app/auction/payments/${paymentId}`);
    expect(paymentRow?.textContent).toContain("รับชำระประมูล");
    expect(paymentRow?.textContent).toContain("1,000.00");
  });

  it("lists a reviewed write-off only for an approver, not for a checker, and never drafts", async () => {
    let writeOffId = "";
    let draftId = "";
    const seed = async (tx: import("@/lib/db").Tx, w: AuctionWorld) => {
      const saleId = await postedSale(tx, w, "30000.00");
      draftId = (await auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "100.00", reason: "ร่างยังไม่ส่ง" })).id;
      writeOffId = (await auction.writeOffs.createDraft(tx, w.maker, { saleId, amount: "500.00", reason: "ติดตามไม่ได้" })).id;
      await auction.writeOffs.act(tx, w.maker, writeOffId, "submit");
      await auction.writeOffs.act(tx, checker(), writeOffId, "review");
    };

    await renderQueue(approver(), seed);
    const list = section(/^รออนุมัติ/);
    const row = linkTo(list, `/app/auction/write-offs/${writeOffId}`);
    expect(row?.textContent).toContain("ตัดหนี้สูญ");
    expect(row?.textContent).toContain("500.00");
    expect(linkTo(list, `/app/auction/write-offs/${draftId}`)).toBeUndefined();
    cleanup();

    await renderQueue(checker(), seed);
    expect(screen.queryByRole("heading", { name: /^รออนุมัติ/ })).toBeNull();
    expect(linkTo(section(/^รอตรวจสอบ/), `/app/auction/write-offs/${writeOffId}`)).toBeUndefined();
  });

  it("shows a cancellation request of a posted payment with its auction page and the cancel prefix", async () => {
    let paymentId = "";
    await renderQueue(checker(), async (tx, w) => {
      const saleId = await postedSale(tx, w, "20000.00");
      paymentId = await draftPayment(tx, w, saleId);
      await auction.payments.act(tx, w.maker, paymentId, "submit");
      await auction.payments.act(tx, checker(), paymentId, "review");
      await auction.payments.requestReversal(tx, w.maker, paymentId, "บันทึกผิดคน");
    });
    const row = linkTo(section(/^รอตรวจสอบ/), `/app/auction/payments/${paymentId}`);
    expect(row?.textContent).toContain("ยกเลิกรายการ");
    expect(row?.textContent).toContain("ยกเลิก: รับชำระ คุณสมชาย ใจดี");
  });
});
