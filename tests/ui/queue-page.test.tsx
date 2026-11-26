// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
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
import { expenses } from "@/modules/expenses";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { disconnect } from "../helpers/db";
import { approvedExpense, actor, approver, cashPayment, checker, draftExpense, maker, tempDocumentStorage, world } from "../helpers/expenses";
import type { World } from "../helpers/expenses";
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

tempDocumentStorage();
afterAll(async () => {
  await disconnect();
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

async function renderQueue(viewer: Actor, seed: (tx: Tx, w: World) => Promise<void>) {
  mocks.requireActor.mockResolvedValue(viewer);
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await world(tx);
    await seed(tx, w);
    render(await QueuePage());
  });
}

const tag = () => `ร้าน ${randomUUID().slice(0, 8)}`;
const section = (heading: RegExp) => screen.getByRole("heading", { name: heading }).closest("section") as HTMLElement;

describe("work queue page", () => {
  it("shows the no-permission banner to someone who neither reviews nor approves, and reads nothing", async () => {
    for (const viewer of [maker(), actor(["system_admin"])]) {
      mocks.requireActor.mockResolvedValue(viewer);
      render(await QueuePage());
      expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
      cleanup();
    }
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("gives a checker the pending-review list only, and an approver the pending-approval list only", async () => {
    const owner = maker();
    const waitingReview = tag();
    const waitingApproval = tag();
    const seed = async (tx: Tx, w: World) => {
      const first = await draftExpense(tx, owner, w, { payee: waitingReview });
      await expenses.act(tx, owner, first, "submit");
      const second = await draftExpense(tx, owner, w, { payee: waitingApproval });
      await expenses.act(tx, owner, second, "submit");
      await expenses.act(tx, checker(), second, "review");
    };

    await renderQueue(checker(), seed);
    expect(screen.getByRole("heading", { name: /^รอตรวจสอบ/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^รออนุมัติ/ })).toBeNull();
    expect(screen.getByText(waitingReview)).toBeTruthy();
    expect(screen.queryByText(waitingApproval)).toBeNull();
    cleanup();

    await renderQueue(approver(), seed);
    expect(screen.queryByRole("heading", { name: /^รอตรวจสอบ/ })).toBeNull();
    expect(screen.getByRole("heading", { name: /^รออนุมัติ/ })).toBeTruthy();
    expect(screen.getByText(waitingApproval)).toBeTruthy();
    expect(screen.queryByText(waitingReview)).toBeNull();
  });

  it("does not offer an approver the records they reviewed themselves", async () => {
    const both = actor(["checker", "approver"], 3);
    const reviewedByMe = tag();
    const reviewedByOther = tag();
    await renderQueue(both, async (tx, w) => {
      const owner = maker();
      const mine = await draftExpense(tx, owner, w, { payee: reviewedByMe });
      await expenses.act(tx, owner, mine, "submit");
      await expenses.act(tx, both, mine, "review");
      const theirs = await draftExpense(tx, owner, w, { payee: reviewedByOther });
      await expenses.act(tx, owner, theirs, "submit");
      await expenses.act(tx, checker(), theirs, "review");
    });
    expect(screen.getByText(reviewedByOther)).toBeTruthy();
    expect(screen.queryByText(reviewedByMe)).toBeNull();
  });

  it("hides the viewer's own records (separation of duties) and drafts", async () => {
    const both = actor(["maker", "checker"]);
    const mine = tag();
    const theirs = tag();
    const draft = tag();
    await renderQueue(both, async (tx, w) => {
      const own = await draftExpense(tx, both, w, { payee: mine });
      await expenses.act(tx, both, own, "submit");
      const stranger = maker();
      const other = await draftExpense(tx, stranger, w, { payee: theirs });
      await expenses.act(tx, stranger, other, "submit");
      await draftExpense(tx, stranger, w, { payee: draft });
    });
    expect(screen.getByText(theirs)).toBeTruthy();
    expect(screen.queryByText(mine)).toBeNull();
    expect(screen.queryByText(draft)).toBeNull();
  });

  it("routes each row to its own detail page, labelling the type and including cancellation requests", async () => {
    const owner = maker();
    const reviewer = checker();
    const expensePayee = tag();
    const cancelPayee = tag();
    let expenseId = "";
    let cancelledId = "";
    let openingId = "";
    await renderQueue(reviewer, async (tx, w) => {
      expenseId = await draftExpense(tx, owner, w, { payee: expensePayee });
      await expenses.act(tx, owner, expenseId, "submit");

      const posted = await approvedExpense(tx, owner, w, { payee: cancelPayee });
      await expenses.act(tx, owner, posted, "pay", cashPayment(w));
      await expenses.requestReversal(tx, owner, posted, "จ่ายผิดคน");
      cancelledId = posted;

      const created = await treasury.openingBalances.createDraft(tx, owner, { financialAccountId: await newCashAccount(tx) });
      openingId = created.id;
      await treasury.openingBalances.saveDraft(tx, owner, openingId, { asOf: "2026-11-01", lines: [{ purposeId: null, amount: "700.00" }] });
      await treasury.openingBalances.act(tx, owner, openingId, "submit");
    });

    const list = section(/^รอตรวจสอบ/);
    const expenseRow = Array.from(list.querySelectorAll("a")).find((a) => a.textContent?.includes(expensePayee));
    expect(expenseRow?.getAttribute("href")).toBe(`/app/expenses/${expenseId}`);
    expect(expenseRow?.textContent).toContain("รายจ่าย");

    const cancelRow = Array.from(list.querySelectorAll("a")).find((a) => a.textContent?.includes(`ยกเลิก: ${cancelPayee}`));
    expect(cancelRow?.getAttribute("href")).toBe(`/app/expenses/${cancelledId}`);
    expect(cancelRow?.textContent).toContain("ยกเลิกรายการ");

    const openingRow = Array.from(list.querySelectorAll("a")).find((a) => a.getAttribute("href") === `/app/treasury/opening/${openingId}`);
    expect(openingRow?.textContent).toContain("ยอดยกมา");
    expect(openingRow?.textContent).toContain("700.00");
  });
});
