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
  actPaymentAction: vi.fn(),
  requestPaymentReversalAction: vi.fn(),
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
  actPaymentAction: mocks.actPaymentAction,
  requestPaymentReversalAction: mocks.requestPaymentReversalAction,
}));

import PaymentDetailPage from "@/app/(app)/app/(guarded)/auction/payments/[id]/page";
import ReceiptPage from "@/app/(app)/app/(guarded)/auction/receipts/[id]/page";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker, maker, tempDocumentStorage } from "../helpers/expenses";
import { auctionWorld, draftPayment, paidPayment, postReversal, postedSale } from "../helpers/auction";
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
  mocks.actPaymentAction.mockResolvedValue({ ok: true, status: "posted" });
  mocks.requestPaymentReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

type Page = typeof ReceiptPage;

async function openAs(page: Page, viewer: (w: AuctionWorld) => Actor, setup: (w: AuctionWorld, tx: Tx) => Promise<string>) {
  await withRollback(async (tx) => {
    mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
    const w = await auctionWorld(tx);
    const id = await setup(w, tx);
    mocks.requireActor.mockResolvedValue(viewer(w));
    render(await page({ params: Promise.resolve({ id }) }));
  });
}

const posted = async (w: AuctionWorld, tx: Tx) => paidPayment(tx, w, await postedSale(tx, w, "5000.00"), { amount: "1500.00" });

describe("receipt page", () => {
  it("shows the RCT number, bidder, amount, method and the not-a-tax-receipt notice, with a print button", async () => {
    await openAs(ReceiptPage, (w) => w.maker, posted);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ใบรับเงิน");
    expect(screen.getByText(/^เลขที่ RCT-/)).toBeTruthy();
    expect(screen.getByText("คุณสมชาย ใจดี")).toBeTruthy();
    expect(screen.getByText("จำนวนเงิน 1,500.00 บาท")).toBeTruthy();
    expect(screen.getByText("เงินสด")).toBeTruthy();
    expect(screen.getByText("ใบรับเงินภายในมูลนิธิ ไม่ใช่ใบเสร็จเพื่อลดหย่อนภาษี")).toBeTruthy();
    expect(screen.getByRole("button", { name: "พิมพ์ใบรับเงิน" })).toBeTruthy();
  });

  it("calls the browser print dialog from the button", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    try {
      await openAs(ReceiptPage, (w) => w.maker, posted);
      await userEvent.setup().click(screen.getByRole("button", { name: "พิมพ์ใบรับเงิน" }));
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hides the menu bars when printing but keeps the receipt itself", async () => {
    await openAs(ReceiptPage, (w) => w.maker, posted);
    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain("@media print");
    expect(css).toContain("header");
    expect(css).toContain("nav");
  });

  it("shows cheque details and a note that the cheque is not final until cleared", async () => {
    await openAs(ReceiptPage, (w) => w.maker, async (w, tx) =>
      paidPayment(tx, w, await postedSale(tx, w, "5000.00"), { amount: "5000.00", method: "cheque", chequeNo: "0012345", chequeBank: "กสิกรไทย" }),
    );
    expect(screen.getByText(/0012345 กสิกรไทย/)).toBeTruthy();
    expect(screen.getByText(/สมบูรณ์เมื่อเรียกเก็บเงินตามเช็คได้แล้ว/)).toBeTruthy();
  });

  it("issues no receipt for a draft or a payment waiting for review", async () => {
    await openAs(ReceiptPage, (w) => w.maker, async (w, tx) => draftPayment(tx, w, await postedSale(tx, w)));
    expect(screen.getByRole("status").textContent).toContain("ออกได้เมื่อการรับชำระผ่านการตรวจสอบ");
    expect(screen.queryByText("ใบรับเงินภายในมูลนิธิ ไม่ใช่ใบเสร็จเพื่อลดหย่อนภาษี")).toBeNull();
    expect(screen.queryByRole("button", { name: "พิมพ์ใบรับเงิน" })).toBeNull();
  });

  it("is void once the payment is reversed", async () => {
    await openAs(ReceiptPage, (w) => w.maker, async (w, tx) => {
      const id = await posted(w, tx);
      const { reversalId } = await auction.payments.requestReversal(tx, w.maker, id, "รับผิดผู้ประมูล");
      await postReversal(tx, reversalId, w.maker);
      return id;
    });
    expect(screen.getByRole("status").textContent).toContain("ใช้ไม่ได้แล้ว");
    expect(screen.queryByRole("button", { name: "พิมพ์ใบรับเงิน" })).toBeNull();
  });

  it("is not found for someone who cannot see the payment", async () => {
    await withRollback(async (tx) => {
      mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await auctionWorld(tx);
      const id = await draftPayment(tx, w, await postedSale(tx, w));
      mocks.requireActor.mockResolvedValue(maker());
      await expect(ReceiptPage({ params: Promise.resolve({ id }) })).rejects.toThrow("NOT_FOUND");
    });
  });
});

describe("payment detail page", () => {
  it("links the receipt only for a posted payment and offers cancelling to its maker with a required reason", async () => {
    let id = "";
    await openAs(PaymentDetailPage, (w) => w.maker, async (w, tx) => {
      id = await posted(w, tx);
      return id;
    });
    expect(screen.getByRole("link", { name: "ดูใบรับเงิน" }).getAttribute("href")).toBe(`/app/auction/receipts/${id}`);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "รับผิดผู้ประมูล");
    await user.click(confirm);
    await waitFor(() => expect(mocks.requestPaymentReversalAction).toHaveBeenCalledWith({ id, reason: "รับผิดผู้ประมูล" }));
  });

  it("shows a draft's owner an edit link and a submit button but no receipt", async () => {
    await openAs(PaymentDetailPage, (w) => w.maker, async (w, tx) => draftPayment(tx, w, await postedSale(tx, w)));
    expect(screen.getByRole("link", { name: "แก้ไขร่าง" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งตรวจสอบ" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ดูใบรับเงิน" })).toBeNull();
  });

  it("gives a checker review, send-back and reject for a submitted payment, but not to its maker", async () => {
    const submitted = async (w: AuctionWorld, tx: Tx) => {
      const id = await draftPayment(tx, w, await postedSale(tx, w));
      await auction.payments.act(tx, w.maker, id, "submit");
      return id;
    };
    await openAs(PaymentDetailPage, () => checker(), submitted);
    expect(screen.getByRole("button", { name: "ตรวจสอบแล้ว" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ส่งกลับแก้ไข" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ไม่อนุมัติ" })).toBeTruthy();
    cleanup();
    await openAs(PaymentDetailPage, (w) => w.maker, submitted);
    expect(screen.queryByRole("button", { name: "ตรวจสอบแล้ว" })).toBeNull();
  });

  it("lists the slip with a view link to the proof route", async () => {
    await openAs(PaymentDetailPage, (w) => w.maker, async (w, tx) =>
      draftPayment(tx, w, await postedSale(tx, w), { method: "transfer" }),
    );
    const view = screen.getByRole("link", { name: "ดู สลิป.pdf" });
    expect(view.getAttribute("href")).toMatch(/^\/app\/auction\/payments\/[0-9a-f-]{36}\/proof\/[0-9a-f-]{36}$/);
  });
});
