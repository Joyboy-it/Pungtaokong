// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  createPaymentAction: vi.fn(),
  savePaymentAction: vi.fn(),
  actPaymentAction: vi.fn(),
  removePaymentProofAction: vi.fn(),
  fetch: vi.fn(),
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
  createPaymentAction: mocks.createPaymentAction,
  savePaymentAction: mocks.savePaymentAction,
  actPaymentAction: mocks.actPaymentAction,
  removePaymentProofAction: mocks.removePaymentProofAction,
}));

import PayPage from "@/app/(app)/app/(guarded)/auction/sales/[id]/pay/page";
import { PaymentForm } from "@/app/(app)/app/(guarded)/auction/sales/[id]/pay/PaymentForm";
import { prisma } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { disconnect } from "../helpers/db";
import { checker } from "../helpers/expenses";
import { auctionWorld, postedSale } from "../helpers/auction";
import type { AuctionWorld } from "../helpers/auction";

const SALE = { id: "77777777-7777-4777-8777-777777777777", bidderName: "คุณสมชาย ใจดี", outstanding: "8000.00", occurredOn: "2020-01-01" };
const ACCOUNTS = [
  { id: "88888888-8888-4888-8888-888888888881", name: "บัญชีหน้างาน", type: "cash" as const },
  { id: "88888888-8888-4888-8888-888888888882", name: "ธนาคารกรุงไทย", type: "bank" as const },
];
const PAYMENT_ID = "99999999-9999-4999-8999-999999999999";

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
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.createPaymentAction.mockResolvedValue({ ok: true, id: PAYMENT_ID });
  mocks.savePaymentAction.mockResolvedValue({ ok: true });
  mocks.actPaymentAction.mockResolvedValue({ ok: true, status: "pending_review" });
  mocks.removePaymentProofAction.mockResolvedValue({ ok: true });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, documentId: "d0000000-0000-4000-8000-000000000001" }) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const form = () => render(<PaymentForm sale={SALE} accounts={ACCOUNTS} />);
const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
const pdfFile = (name = "สลิป.pdf") => new File(["%PDF-1.4"], name, { type: "application/pdf" });

describe("PaymentForm", () => {
  it("prefills the outstanding amount with a decimal keypad and shows no method-specific fields yet", () => {
    form();
    const amount = screen.getByLabelText("ยอดที่รับ (บาท)") as HTMLInputElement;
    expect(amount.value).toBe("8,000.00");
    expect(amount.getAttribute("inputmode")).toBe("decimal");
    expect(screen.queryByLabelText("เลขที่เช็ค")).toBeNull();
    expect(screen.queryByText("สลิปหรือหลักฐานการโอน")).toBeNull();
  });

  it("changes the fields with the method: cash shows cash accounts, transfer shows bank accounts and a slip, cheque shows cheque details", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^เงินสด/ }));
    expect(screen.getByRole("radio", { name: "บัญชีหน้างาน" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "ธนาคารกรุงไทย" })).toBeNull();

    await user.click(screen.getByRole("radio", { name: /^โอนเงิน/ }));
    expect(screen.getByRole("radio", { name: "ธนาคารกรุงไทย" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "บัญชีหน้างาน" })).toBeNull();
    expect(screen.getByText("สลิปหรือหลักฐานการโอน")).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: /^เช็ค/ }));
    expect(screen.getByLabelText("เลขที่เช็ค")).toBeTruthy();
    expect(screen.getByLabelText("ธนาคารที่ออกเช็ค")).toBeTruthy();
    expect(screen.getByLabelText("วันที่บนเช็ค")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "ธนาคารกรุงไทย" })).toBeNull();
  });

  it("shows each problem beside its field and in the summary, keeps what was typed, and calls no server action", async () => {
    const user = userEvent.setup();
    form();
    const amount = screen.getByLabelText("ยอดที่รับ (บาท)");
    await user.clear(amount);
    await user.type(amount, "9000");
    await submit(user);
    expect(screen.getAllByText(/ยอดที่รับเกินยอดค้างชำระ/)).toHaveLength(2);
    expect(screen.getAllByText("กรุณาเลือกวิธีรับเงิน")).toHaveLength(2);
    expect((screen.getByLabelText("ยอดที่รับ (บาท)") as HTMLInputElement).value).toBe("9,000.00");
    expect(mocks.createPaymentAction).not.toHaveBeenCalled();
  });

  it("requires an account for cash and all cheque details", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^เงินสด/ }));
    await submit(user);
    expect(screen.getAllByText("กรุณาเลือกบัญชีเงินสดที่รับเงิน").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("radio", { name: /^เช็ค/ }));
    await submit(user);
    expect(screen.getAllByText("กรุณากรอกเลขที่เช็ค").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("กรุณากรอกธนาคารที่ออกเช็ค").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("กรุณาเลือกวันที่บนเช็ค").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createPaymentAction).not.toHaveBeenCalled();
  });

  it("refuses a payment date before the sale date", async () => {
    const user = userEvent.setup();
    form();
    fireEvent.change(screen.getByLabelText("วันที่รับเงิน"), { target: { value: "2019-12-31" } });
    await submit(user);
    expect(screen.getAllByText("วันที่รับเงินต้องไม่ก่อนวันที่ขาย").length).toBeGreaterThanOrEqual(1);
  });

  it("will not send a transfer without a slip", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^โอนเงิน/ }));
    await user.click(screen.getByRole("radio", { name: "ธนาคารกรุงไทย" }));
    await submit(user);
    expect(screen.getAllByText("กรุณาแนบสลิปหรือหลักฐานการโอนก่อนส่ง").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createPaymentAction).not.toHaveBeenCalled();
  });

  it("confirms with the amount and bidder, then creates, saves and submits a cash payment", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^เงินสด/ }));
    await user.click(screen.getByRole("radio", { name: "บัญชีหน้างาน" }));
    const amount = screen.getByLabelText("ยอดที่รับ (บาท)");
    await user.clear(amount);
    await user.type(amount, "3000");
    await submit(user);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("3,000.00 บาท");
    expect(dialog.textContent).toContain("คุณสมชาย ใจดี");
    expect(mocks.createPaymentAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/payments/${PAYMENT_ID}`));
    expect(mocks.createPaymentAction).toHaveBeenCalledWith({ saleId: SALE.id });
    expect(mocks.savePaymentAction).toHaveBeenCalledWith(
      expect.objectContaining({ id: PAYMENT_ID, amount: "3000.00", method: "cash", financialAccountId: ACCOUNTS[0].id, note: "" }),
    );
    expect(mocks.actPaymentAction).toHaveBeenCalledWith({ id: PAYMENT_ID, action: "submit" });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("uploads the slip to the new draft before submitting a transfer", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^โอนเงิน/ }));
    await user.click(screen.getByRole("radio", { name: "ธนาคารกรุงไทย" }));
    await user.upload(screen.getByLabelText("เลือกไฟล์"), pdfFile());
    expect(screen.getByText("สลิป.pdf")).toBeTruthy();
    await submit(user);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0][0]).toBe(`/app/auction/payments/${PAYMENT_ID}/proof`);
    expect(mocks.fetch.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.savePaymentAction.mock.invocationCallOrder[0]);
    expect(mocks.fetch.mock.invocationCallOrder[0]).toBeLessThan(mocks.actPaymentAction.mock.invocationCallOrder[0]);
  });

  it("sends a cheque with its details", async () => {
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^เช็ค/ }));
    await user.type(screen.getByLabelText("เลขที่เช็ค"), "0012345");
    await user.type(screen.getByLabelText("ธนาคารที่ออกเช็ค"), "กสิกรไทย");
    fireEvent.change(screen.getByLabelText("วันที่บนเช็ค"), { target: { value: "2099-01-01" } });
    await submit(user);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    expect(mocks.savePaymentAction).toHaveBeenCalledWith(
      expect.objectContaining({ method: "cheque", chequeNo: "0012345", chequeBank: "กสิกรไทย", chequeDate: "2099-01-01" }),
    );
  });

  it("keeps the draft when submitting fails and does not create a second one on retry", async () => {
    mocks.actPaymentAction.mockResolvedValueOnce({ ok: false, message: "ส่งตรวจสอบไม่สำเร็จ ลองใหม่อีกครั้ง" });
    const user = userEvent.setup();
    form();
    await user.click(screen.getByRole("radio", { name: /^เงินสด/ }));
    await user.click(screen.getByRole("radio", { name: "บัญชีหน้างาน" }));

    await submit(user);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    expect(await screen.findByText("ส่งตรวจสอบไม่สำเร็จ ลองใหม่อีกครั้ง")).toBeTruthy();
    expect(mocks.push).not.toHaveBeenCalled();

    await submit(user);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/payments/${PAYMENT_ID}`));
    expect(mocks.createPaymentAction).toHaveBeenCalledTimes(1);
    expect(mocks.actPaymentAction).toHaveBeenCalledTimes(2);
  });

  it("opens a sent-back draft with its values and existing slip, and asks for a reason to remove the slip", async () => {
    const user = userEvent.setup();
    render(
      <PaymentForm
        sale={SALE}
        accounts={ACCOUNTS}
        draft={{
          id: PAYMENT_ID,
          amount: "2500.00",
          paidOn: "2026-11-20",
          method: "transfer",
          financialAccountId: ACCOUNTS[1].id,
          chequeNo: null,
          chequeBank: null,
          chequeDate: null,
          note: "โอนผ่านแอป",
          proofs: [{ id: "d0000000-0000-4000-8000-000000000002", fileName: "slip-old.pdf", kind: "payment_proof", size: 2048 }],
        }}
      />,
    );
    expect((screen.getByLabelText("ยอดที่รับ (บาท)") as HTMLInputElement).value).toBe("2,500.00");
    expect((screen.getByLabelText("หมายเหตุ") as HTMLInputElement).value).toBe("โอนผ่านแอป");
    expect((screen.getByRole("radio", { name: "ธนาคารกรุงไทย" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("slip-old.pdf")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "ถอดออก slip-old.pdf" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันถอดไฟล์" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ส่งผิดใบ");
    await user.click(confirm);
    await waitFor(() =>
      expect(mocks.removePaymentProofAction).toHaveBeenCalledWith({ id: PAYMENT_ID, documentId: "d0000000-0000-4000-8000-000000000002", reason: "ส่งผิดใบ" }),
    );
    await waitFor(() => expect(screen.queryByText("slip-old.pdf")).toBeNull());
  });
});

describe("pay page", () => {
  async function openAs(viewer: (w: AuctionWorld) => Actor, setup: (w: AuctionWorld, tx: Tx) => Promise<string>) {
    await withRollback(async (tx) => {
      mocks.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await auctionWorld(tx);
      const id = await setup(w, tx);
      mocks.requireActor.mockResolvedValue(viewer(w));
      render(await PayPage({ params: Promise.resolve({ id }) }));
    });
  }

  it("loads the form for a posted sale with its outstanding amount and only active accounts of the right type", async () => {
    await openAs((w) => w.maker, (w, tx) => postedSale(tx, w, "12500.00"));
    expect((screen.getByLabelText("ยอดที่รับ (บาท)") as HTMLInputElement).value).toBe("12,500.00");
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toMatch(/^\/app\/auction\/sales\/[0-9a-f-]{36}$/);
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: /^เงินสด/ }));
    expect(screen.getAllByRole("radio").length).toBeGreaterThanOrEqual(4);
  });

  it("refuses a sale that is still a draft", async () => {
    await openAs((w) => w.maker, async (w, tx) => {
      const { id } = await auction.sales.createDraft(tx, w.maker, { eventId: w.eventId, bidderId: w.bidderId });
      return id;
    });
    expect(screen.getByRole("status").textContent).toContain("รับชำระได้เฉพาะยอดขายที่บันทึกบัญชีแล้ว");
    expect(screen.queryByLabelText("ยอดที่รับ (บาท)")).toBeNull();
  });

  it("blocks people who cannot record transactions", async () => {
    await openAs(() => checker(), (w, tx) => postedSale(tx, w));
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์");
    expect(screen.queryByLabelText("ยอดที่รับ (บาท)")).toBeNull();
  });
});
