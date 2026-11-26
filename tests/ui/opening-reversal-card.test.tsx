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

import OpeningDetailPage from "@/app/(app)/app/(guarded)/treasury/opening/[id]/page";
import { prisma } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { disconnect } from "../helpers/db";
import { checker, maker, reviewAndApprove, world } from "../helpers/expenses";
import { newCashAccount } from "../helpers/treasury";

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
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

/** ยอดยกมาที่ Post แล้วของผู้บันทึก owner เปิดหน้าเป็น viewer และขอกลับรายการก่อนเปิดหน้าถ้าสั่ง */
async function renderOpening(viewer: Actor, owner: Actor, requested: boolean) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    await world(tx);
    const { id } = await treasury.openingBalances.createDraft(tx, owner, { financialAccountId: await newCashAccount(tx) });
    await treasury.openingBalances.saveDraft(tx, owner, id, { asOf: "2026-11-01", lines: [{ purposeId: null, amount: "700.00" }] });
    await treasury.openingBalances.act(tx, owner, id, "submit");
    await reviewAndApprove((by, action) => treasury.openingBalances.act(tx, by, id, action));
    await treasury.openingBalances.act(tx, owner, id, "post");
    if (requested) await treasury.openingBalances.requestReversal(tx, owner, id, "บันทึกยอดผิด");
    render(await OpeningDetailPage({ params: Promise.resolve({ id }) }));
    expect((await reversals.list(tx, { sourceType: "opening_balance", sourceId: id })).length).toBe(requested ? 1 : 0);
  });
}

const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent?.trim());

describe("opening balance detail page: cancellation request", () => {
  it("offers the request button to the maker while none is open", async () => {
    const owner = maker();
    await renderOpening(owner, owner, false);
    expect(buttons()).toEqual(["ขอกลับรายการ"]);
    expect(screen.queryByRole("heading", { name: "คำขอยกเลิกรายการ" })).toBeNull();
  });

  it("shows the open request and hides the request button, giving a checker the review buttons", async () => {
    const owner = maker();
    await renderOpening(checker(), owner, true);
    const card = screen.getByRole("heading", { name: "คำขอยกเลิกรายการ" }).closest("div") as HTMLElement;
    expect(card.textContent).toContain("บันทึกยอดผิด");
    expect(card.textContent).toContain("700.00");
    expect(buttons()).toEqual(["ตรวจสอบแล้ว", "ส่งกลับให้แก้ไข", "ไม่อนุมัติ"]);
    cleanup();

    await renderOpening(owner, owner, true);
    expect(buttons()).toEqual([]);
  });
});
