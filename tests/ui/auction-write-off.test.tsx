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
  createWriteOffAction: vi.fn(),
  saveWriteOffAction: vi.fn(),
  actWriteOffAction: vi.fn(),
  requestWriteOffReversalAction: vi.fn(),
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
  createWriteOffAction: mocks.createWriteOffAction,
  saveWriteOffAction: mocks.saveWriteOffAction,
  actWriteOffAction: mocks.actWriteOffAction,
  requestWriteOffReversalAction: mocks.requestWriteOffReversalAction,
}));

import NewWriteOffPage from "@/app/(app)/app/(guarded)/auction/write-offs/new/page";
import WriteOffDetailPage from "@/app/(app)/app/(guarded)/auction/write-offs/[id]/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker } from "../helpers/expenses";
import { auctionWorld, draftWriteOff, postedSale, postedWriteOff } from "../helpers/auction";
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
  mocks.createWriteOffAction.mockResolvedValue({ ok: true, id: "66666666-6666-4666-8666-666666666666" });
  mocks.actWriteOffAction.mockResolvedValue({ ok: true, status: "pending_review" });
  mocks.requestWriteOffReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

async function openNew(viewer: (w: AuctionWorld) => Actor, setup: (w: AuctionWorld, tx: Tx) => Promise<string>) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    const saleId = await setup(w, tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(await NewWriteOffPage({ searchParams: Promise.resolve({ sale: saleId }) }));
  });
}

async function openDetail(viewer: (w: AuctionWorld) => Actor, setup: (w: AuctionWorld, tx: Tx) => Promise<string>) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    const id = await setup(w, tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(await WriteOffDetailPage({ params: Promise.resolve({ id }) }));
  });
}

describe("new write-off page", () => {
  it("prefills the outstanding amount and explains that a smaller amount is allowed", async () => {
    await openNew((w) => w.maker, (w, tx) => postedSale(tx, w, "8000.00"));
    expect((screen.getByLabelText("ยอดที่ตัดหนี้สูญ (บาท)") as HTMLInputElement).value).toBe("8,000.00");
    expect(screen.getByLabelText("ยอดที่ตัดหนี้สูญ (บาท)").getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByText(/ตัดบางส่วนได้/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" })).toBeTruthy();
  });

  it("flags an amount above the outstanding beside the field and does not call the server", async () => {
    await openNew((w) => w.maker, (w, tx) => postedSale(tx, w, "8000.00"));
    const user = userEvent.setup();
    const amount = screen.getByLabelText("ยอดที่ตัดหนี้สูญ (บาท)");
    await user.clear(amount);
    await user.type(amount, "9000");
    await user.type(screen.getByLabelText("เหตุผล"), "ติดต่อไม่ได้");
    await user.click(screen.getByRole("button", { name: "บันทึกร่าง" }));
    expect(screen.getAllByText(/ยอดที่ตัดเกินยอดค้าง/).length).toBeGreaterThanOrEqual(1);
    expect(mocks.createWriteOffAction).not.toHaveBeenCalled();
  });

  it("requires a reason", async () => {
    await openNew((w) => w.maker, (w, tx) => postedSale(tx, w, "8000.00"));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "บันทึกร่าง" }));
    expect(screen.getAllByText("กรุณาบอกเหตุผลที่ตัดหนี้สูญ").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createWriteOffAction).not.toHaveBeenCalled();
  });

  it("saves a partial write-off as a draft and opens its page", async () => {
    let saleId = "";
    await openNew((w) => w.maker, async (w, tx) => {
      saleId = await postedSale(tx, w, "8000.00");
      return saleId;
    });
    const user = userEvent.setup();
    const amount = screen.getByLabelText("ยอดที่ตัดหนี้สูญ (บาท)");
    await user.clear(amount);
    await user.type(amount, "3000");
    await user.type(screen.getByLabelText("เหตุผล"), "ติดต่อไม่ได้");
    await user.click(screen.getByRole("button", { name: "บันทึกร่าง" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/app/auction/write-offs/66666666-6666-4666-8666-666666666666"));
    expect(mocks.createWriteOffAction).toHaveBeenCalledWith({ saleId, amount: "3000.00", reason: "ติดต่อไม่ได้" });
  });

  it("refuses a sale with nothing outstanding or one that is not posted", async () => {
    await openNew((w) => w.maker, async (w, tx) => {
      const id = await postedSale(tx, w, "500.00");
      await postedWriteOff(tx, w, id, "500.00");
      return id;
    });
    expect(screen.getByRole("status").textContent).toContain("ยังมียอดค้างชำระ");
    expect(screen.queryByRole("button", { name: "บันทึกร่าง" })).toBeNull();
  });

  it("blocks people who cannot record transactions", async () => {
    await openNew(() => checker(), (w, tx) => postedSale(tx, w));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(screen.queryByRole("button", { name: "บันทึกร่าง" })).toBeNull();
  });
});

describe("write-off detail page", () => {
  const draft = (w: AuctionWorld, tx: Tx) => postedSale(tx, w, "8000.00").then((saleId) => draftWriteOff(tx, w, saleId, "3000.00", "ติดต่อไม่ได้"));

  it("shows the owner an edit link and a submit button, with the amount and reason", async () => {
    await openDetail((w) => w.maker, draft);
    expect(screen.getByText("3,000.00 บาท")).toBeTruthy();
    expect(screen.getByText("ติดต่อไม่ได้")).toBeTruthy();
    expect(screen.getByRole("link", { name: "แก้ไขร่าง" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งตรวจสอบ" })).toBeTruthy();
  });

  it("does not show a draft's buttons to a checker (the draft is not even theirs to see)", async () => {
    await withRollback(async (tx) => {
      mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await auctionWorld(tx);
      const id = await draft(w, tx);
      mocks.requireActor.mockResolvedValue(checker());
      await expect(WriteOffDetailPage({ params: Promise.resolve({ id }) })).rejects.toThrow("NOT_FOUND");
    });
  });

  it("offers a checker the review actions once submitted, with a reason required for send-back", async () => {
    await openDetail(() => checker(), async (w, tx) => {
      const id = await draft(w, tx);
      await auction.writeOffs.act(tx, w.maker, id, "submit");
      return id;
    });
    expect(screen.getByRole("button", { name: "ตรวจสอบแล้ว" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "แก้ไขร่าง" })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ส่งกลับแก้ไข" }));
    const dialog = screen.getByRole("alertdialog");
    expect((within(dialog).getByRole("button", { name: "ยืนยันส่งกลับแก้ไข" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks for a reason before requesting to cancel a posted write-off", async () => {
    let writeOffId = "";
    await openDetail((w) => w.maker, async (w, tx) => {
      const saleId = await postedSale(tx, w, "8000.00");
      writeOffId = await postedWriteOff(tx, w, saleId, "3000.00");
      return writeOffId;
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ลูกหนี้นำเงินมาชำระ");
    await user.click(confirm);
    await waitFor(() => expect(mocks.requestWriteOffReversalAction).toHaveBeenCalledWith({ id: writeOffId, reason: "ลูกหนี้นำเงินมาชำระ" }));
    expect(mocks.actWriteOffAction).not.toHaveBeenCalled();
  });
});
