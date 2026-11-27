// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  createClearingAction: vi.fn(),
  actClearingAction: vi.fn(),
  requestClearingReversalAction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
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
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createClearingAction: mocks.createClearingAction,
  actClearingAction: mocks.actClearingAction,
  requestClearingReversalAction: mocks.requestClearingReversalAction,
}));

import ChequesPage from "@/app/(app)/app/(guarded)/auction/cheques/page";
import ClearChequePage from "@/app/(app)/app/(guarded)/auction/cheques/[id]/clear/page";
import ClearingDetailPage from "@/app/(app)/app/(guarded)/auction/clearings/[id]/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { actor, checker, today } from "../helpers/expenses";
import { auctionWorld, clearedCheque, receivedCheque } from "../helpers/auction";
import type { AuctionWorld } from "../helpers/auction";

const CLEARING_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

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
  mocks.createClearingAction.mockResolvedValue({ ok: true, id: CLEARING_ID });
  mocks.actClearingAction.mockResolvedValue({ ok: true, status: "posted" });
  mocks.requestClearingReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

async function inWorld(viewer: (w: AuctionWorld) => Actor, show: (w: AuctionWorld, tx: Tx) => Promise<React.ReactElement>) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(await show(w, tx));
  });
}

describe("cheques page", () => {
  it("lists only cheques that have not been cleared, with number, bank, bidder and amount", async () => {
    await inWorld(
      (w) => w.maker,
      async (w, tx) => {
        await receivedCheque(tx, w, { amount: "5000.00" });
        const second = await receivedCheque(tx, w, { amount: "7000.00" });
        await clearedCheque(tx, w, second.chequeId);
        return ChequesPage();
      },
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText(/เช็คเลขที่ 0012345 · ธนาคารทดสอบ/)).toBeTruthy();
    expect(screen.getByText("5,000.00 บาท")).toBeTruthy();
    expect(screen.queryByText("7,000.00 บาท")).toBeNull();
    expect(screen.getByText(/คุณสมชาย ใจดี/)).toBeTruthy();
  });

  it("offers 'บันทึกว่าเรียกเก็บแล้ว' to makers only", async () => {
    await inWorld(
      (w) => w.maker,
      async (w, tx) => {
        await receivedCheque(tx, w);
        return ChequesPage();
      },
    );
    expect(screen.getByRole("link", { name: "บันทึกว่าเรียกเก็บแล้ว" }).getAttribute("href")).toMatch(/^\/app\/auction\/cheques\/[0-9a-f-]{36}\/clear$/);
    cleanup();
    await inWorld(
      () => checker(),
      async (w, tx) => {
        await receivedCheque(tx, w);
        return ChequesPage();
      },
    );
    expect(screen.queryByRole("link", { name: "บันทึกว่าเรียกเก็บแล้ว" })).toBeNull();
    expect(screen.getByText(/เช็คเลขที่ 0012345/)).toBeTruthy();
  });

  it("says so when no cheque is waiting", async () => {
    await inWorld((w) => w.maker, () => ChequesPage());
    expect(screen.getByText("ไม่มีเช็คที่รอเรียกเก็บ")).toBeTruthy();
  });

  it("shows the no-permission banner and reads nothing for someone without income permission", async () => {
    mocks.requireActor.mockResolvedValue(actor(["system_admin"]));
    render(await ChequesPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });
});

describe("clear cheque page", () => {
  it("offers only bank accounts, validates, confirms with the cheque, then creates and submits", async () => {
    let chequeId = "";
    await inWorld(
      (w) => w.maker,
      async (w, tx) => {
        chequeId = (await receivedCheque(tx, w, { amount: "5000.00" })).chequeId;
        return ClearChequePage({ params: Promise.resolve({ id: chequeId }) });
      },
    );
    const user = userEvent.setup();
    expect(screen.getByText(/5,000.00 บาท/)).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /เงินสด/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("กรุณาเลือกบัญชีธนาคารที่เงินเข้า").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createClearingAction).not.toHaveBeenCalled();

    await user.click(screen.getAllByRole("radio")[0]);
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("เช็คเลขที่ 0012345");
    expect(dialog.textContent).toContain("5,000.00 บาท");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/clearings/${CLEARING_ID}`));
    expect(mocks.createClearingAction).toHaveBeenCalledWith(expect.objectContaining({ chequeId, financialAccountId: expect.any(String) }));
    expect(mocks.actClearingAction).toHaveBeenCalledWith({ id: CLEARING_ID, action: "submit" });
  });

  it("says the cheque is gone once it has been cleared", async () => {
    await inWorld(
      (w) => w.maker,
      async (w, tx) => {
        const { chequeId } = await receivedCheque(tx, w);
        await clearedCheque(tx, w, chequeId);
        return ClearChequePage({ params: Promise.resolve({ id: chequeId }) });
      },
    );
    expect(screen.getByRole("status").textContent).toContain("ไม่พบเช็คใบนี้");
  });

  it("blocks people who cannot record transactions", async () => {
    await inWorld(
      () => checker(),
      async (w, tx) => {
        const { chequeId } = await receivedCheque(tx, w);
        return ClearChequePage({ params: Promise.resolve({ id: chequeId }) });
      },
    );
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
  });
});

describe("clearing detail page", () => {
  const submitted = async (w: AuctionWorld, tx: Tx) => {
    const { chequeId } = await receivedCheque(tx, w);
    const { id } = await auction.cheques.createClearing(tx, w.maker, { chequeId, financialAccountId: w.bankAccountId, clearedOn: today() });
    await auction.cheques.act(tx, w.maker, id, "submit");
    return id;
  };

  it("gives a checker review, send-back and reject, and the maker none of them", async () => {
    await inWorld(
      () => checker(),
      async (w, tx) => ClearingDetailPage({ params: Promise.resolve({ id: await submitted(w, tx) }) }),
    );
    expect(screen.getByRole("button", { name: "ตรวจสอบแล้ว" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งกลับแก้ไข" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ไม่อนุมัติ" })).toBeTruthy();
    cleanup();
    await inWorld(
      (w) => w.maker,
      async (w, tx) => ClearingDetailPage({ params: Promise.resolve({ id: await submitted(w, tx) }) }),
    );
    expect(screen.queryByRole("button", { name: "ตรวจสอบแล้ว" })).toBeNull();
  });

  it("lets the maker ask to cancel a posted clearing (bounced cheque) only with a reason", async () => {
    let id = "";
    await inWorld(
      (w) => w.maker,
      async (w, tx) => {
        const { chequeId } = await receivedCheque(tx, w);
        id = await clearedCheque(tx, w, chequeId);
        return ClearingDetailPage({ params: Promise.resolve({ id }) });
      },
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("0012345");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "เช็คเด้ง");
    await user.click(confirm);
    await waitFor(() => expect(mocks.requestClearingReversalAction).toHaveBeenCalledWith({ id, reason: "เช็คเด้ง" }));
  });
});
