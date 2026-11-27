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
  actSaleAction: vi.fn(),
  requestSaleReversalAction: vi.fn(),
  addFollowUpAction: vi.fn(),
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
  actSaleAction: mocks.actSaleAction,
  requestSaleReversalAction: mocks.requestSaleReversalAction,
  addFollowUpAction: mocks.addFollowUpAction,
}));

import SaleDetailPage from "@/app/(app)/app/(guarded)/auction/sales/[id]/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { approver, checker, maker } from "../helpers/expenses";
import { auctionWorld, draftSale, paidPayment, postedOpeningSale, postedSale } from "../helpers/auction";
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
  mocks.actSaleAction.mockResolvedValue({ ok: true, status: "posted" });
  mocks.requestSaleReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

/** เปิดหน้ารายละเอียดยอดขายในฐานะผู้ดู: `setup` สร้างข้อมูลและคืน id ยอดขาย (รับ world ที่ผู้บันทึกคือ w.maker) */
async function openAs(viewer: (w: AuctionWorld) => Actor, setup: (w: AuctionWorld, tx: Tx) => Promise<string>) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    const id = await setup(w, tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(await SaleDetailPage({ params: Promise.resolve({ id }) }));
  });
}

const button = (name: string) => screen.queryByRole("button", { name });
const link = (name: string) => screen.queryByRole("link", { name });

describe("sale detail page", () => {
  it("lets the owner continue a draft but shows no review buttons", async () => {
    await openAs((w) => w.maker, (w, tx) => draftSale(tx, w));
    expect(link("แก้ไขร่างและส่งตรวจสอบ")).toBeTruthy();
    expect(link("รับชำระ")).toBeNull();
    expect(button("ตรวจสอบแล้ว")).toBeNull();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" })).toBeTruthy();
  });

  it("shows review, send-back and reject to a checker, and none of them to the maker who wrote it", async () => {
    const pending = async (w: AuctionWorld, tx: Tx) => {
      const id = await draftSale(tx, w);
      await auction.sales.act(tx, w.maker, id, "submit");
      return id;
    };
    await openAs(() => checker(), pending);
    expect(button("ตรวจสอบแล้ว")).toBeTruthy();
    expect(button("ส่งกลับแก้ไข")).toBeTruthy();
    expect(button("ไม่อนุมัติ")).toBeTruthy();
    cleanup();

    await openAs((w) => w.maker, pending);
    expect(button("ตรวจสอบแล้ว")).toBeNull();
    expect(button("ส่งกลับแก้ไข")).toBeNull();
    expect(button("ไม่อนุมัติ")).toBeNull();
  });

  it("asks for confirmation and a reason when sending a sale back", async () => {
    await openAs(() => checker(), async (w, tx) => {
      const id = await draftSale(tx, w);
      await auction.sales.act(tx, w.maker, id, "submit");
      return id;
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ส่งกลับแก้ไข" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันส่งกลับแก้ไข" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ราคาไม่ตรงกับใบประมูล");
    await user.click(confirm);
    await waitFor(() => expect(mocks.actSaleAction).toHaveBeenCalledWith(expect.objectContaining({ action: "sendBack", reason: "ราคาไม่ตรงกับใบประมูล" })));
  });

  it("shows pay and write-off links and the money summary while the sale is unpaid", async () => {
    await openAs((w) => w.maker, (w, tx) => postedSale(tx, w, "12500.00"));
    const pay = link("รับชำระ");
    expect(pay?.getAttribute("href")).toMatch(/^\/app\/auction\/sales\/[0-9a-f-]{36}\/pay$/);
    expect(link("ตัดหนี้สูญ")?.getAttribute("href")).toMatch(/^\/app\/auction\/write-offs\/new\?sale=[0-9a-f-]{36}$/);
    expect(screen.getByText("ยอดค้างชำระ").nextElementSibling?.textContent).toBe("12,500.00 บาท");
    expect(button("ขอยกเลิกรายการ")).toBeTruthy();
  });

  it("hides pay and write-off once nothing is outstanding", async () => {
    await openAs((w) => w.maker, async (w, tx) => {
      const id = await postedSale(tx, w, "1000.00");
      await paidPayment(tx, w, id, { amount: "1000.00" });
      return id;
    });
    expect(screen.getByText("ยอดค้างชำระ").nextElementSibling?.textContent).toBe("0.00 บาท");
    expect(link("รับชำระ")).toBeNull();
    expect(link("ตัดหนี้สูญ")).toBeNull();
  });

  it("requires a reason before asking to cancel a posted sale, and sends it to the reversal action", async () => {
    let saleId = "";
    await openAs((w) => w.maker, async (w, tx) => {
      saleId = await postedSale(tx, w);
      return saleId;
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "บันทึกผิดผู้ประมูล");
    await user.click(confirm);
    await waitFor(() => expect(mocks.requestSaleReversalAction).toHaveBeenCalledWith({ id: saleId, reason: "บันทึกผิดผู้ประมูล" }));
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("does not offer cancelling to someone who did not record the sale", async () => {
    await openAs(() => approver(), (w, tx) => postedSale(tx, w));
    expect(button("ขอยกเลิกรายการ")).toBeNull();
    expect(link("รับชำระ")).toBeNull();
    expect(link("ตัดหนี้สูญ")).toBeNull();
  });

  it("labels an opening receivable as 'ยอดขายยกมา' and shows the as-of date instead of an auction round", async () => {
    await openAs((w) => w.maker, (w, tx) => postedOpeningSale(tx, w));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("ยอดขายยกมา");
    expect(screen.getByText("ยกมา ณ วันที่")).toBeTruthy();
    expect(screen.queryByText("รายการสินค้า")).toBeNull();
  });

  it("shows a follow-up form on an open debt and a note once one exists", async () => {
    await openAs((w) => w.maker, async (w, tx) => {
      const id = await postedSale(tx, w);
      await auction.followUps.add(tx, w.maker, { saleId: id, note: "โทรแล้ว นัดจ่ายสิ้นเดือน" });
      return id;
    });
    expect(screen.getByText(/โทรแล้ว นัดจ่ายสิ้นเดือน/)).toBeTruthy();
    expect(screen.getByLabelText("บันทึกการติดตาม")).toBeTruthy();
  });

  it("is a not-found page for an unknown sale", async () => {
    mocks.requireActor.mockResolvedValue(maker());
    await withRollback(async (tx) => {
      mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      await expect(SaleDetailPage({ params: Promise.resolve({ id: "55555555-5555-4555-8555-555555555555" }) })).rejects.toThrow("NOT_FOUND");
    });
  });
});
