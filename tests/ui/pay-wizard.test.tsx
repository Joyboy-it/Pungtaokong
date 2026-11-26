// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  payExpenseAction: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/(app)/app/(guarded)/expenses/actions", () => ({ payExpenseAction: mocks.payExpenseAction }));

import { PayWizard } from "@/app/(app)/app/(guarded)/expenses/[id]/pay/PayWizard";
import { bangkokDate } from "@/lib/time";

const ID = "33333333-3333-4333-8333-333333333333";
const CASH = "44444444-4444-4444-8444-444444444444";
const BANK = "55555555-5555-4555-8555-555555555555";
type User = ReturnType<typeof userEvent.setup>;

function renderWizard(o: { accounts?: { id: string; name: string; balance: string | null }[]; proofs?: never[] } = {}) {
  return render(
    <PayWizard
      expenseId={ID}
      payee="ร้านสมชาย"
      total="12500.00"
      expenseDate="2026-01-01"
      accounts={o.accounts ?? [{ id: CASH, name: "เงินสดหลัก", balance: "50000.00" }, { id: BANK, name: "บัญชีออมทรัพย์", balance: "3000.00" }]}
      proofs={o.proofs ?? []}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.payExpenseAction.mockResolvedValue({ ok: true, warnings: [] });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, documentId: "d1" }) });
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const next = (user: User) => user.click(screen.getByRole("button", { name: "ถัดไป" }));

async function fillStepOne(user: User, method: RegExp, account: RegExp) {
  await user.click(screen.getByRole("radio", { name: method }));
  await user.click(screen.getByRole("radio", { name: account }));
}

describe("pay wizard step 1", () => {
  it("validates on next and tells the user what to choose", async () => {
    const user = userEvent.setup();
    renderWizard();
    await next(user);
    expect(screen.getByText("กรุณาเลือกวิธีจ่ายเงิน")).toBeTruthy();
    expect(screen.getByText("กรุณาเลือกบัญชีที่จะจ่ายเงินออก")).toBeTruthy();
    expect(screen.getByText("ขั้นที่ 1 จาก 2")).toBeTruthy();
  });

  it("shows each account's balance and warns when it is below the amount to pay", async () => {
    renderWizard();
    const cash = screen.getByRole("radio", { name: /เงินสดหลัก/ }).closest("label") as HTMLElement;
    const bank = screen.getByRole("radio", { name: /บัญชีออมทรัพย์/ }).closest("label") as HTMLElement;
    expect(cash.textContent).toContain("50,000.00");
    expect(cash.textContent).not.toContain("น้อยกว่ายอดที่จะจ่าย");
    expect(bank.textContent).toContain("3,000.00");
    expect(bank.textContent).toContain("น้อยกว่ายอดที่จะจ่าย");
  });

  it("shows no balance to someone who may not see it", () => {
    renderWizard({ accounts: [{ id: CASH, name: "เงินสดหลัก", balance: null }] });
    expect(screen.getByRole("radio", { name: /เงินสดหลัก/ }).closest("label")?.textContent).not.toContain("เงินคงเหลือ");
  });

  it("asks for the cheque number only when paying by cheque, and requires it", async () => {
    const user = userEvent.setup();
    renderWizard();
    expect(screen.queryByLabelText("เลขที่เช็ค")).toBeNull();
    await fillStepOne(user, /เช็ค/, /เงินสดหลัก/);
    expect(screen.getByLabelText("เลขที่เช็ค")).toBeTruthy();
    await next(user);
    expect(screen.getByText("กรุณากรอกเลขที่เช็ค")).toBeTruthy();
    expect(screen.getByText("ขั้นที่ 1 จาก 2")).toBeTruthy();
  });

  it("rejects a pay date before the expense date", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /^เงินสด(?!หลัก)/, /เงินสดหลัก/);
    const date = screen.getByLabelText("วันที่จ่ายเงิน");
    await user.clear(date);
    await user.type(date, "2025-12-31");
    await next(user);
    expect(screen.getByText("วันที่จ่ายต้องไม่ก่อนวันที่ของรายจ่าย")).toBeTruthy();
  });
});

describe("pay wizard step 2", () => {
  it("cash needs no proof and the confirm dialog restates amount, payee and account", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /^เงินสด(?!หลัก)/, /เงินสดหลัก/);
    await next(user);
    expect(screen.getByText("ขั้นที่ 2 จาก 2")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ตรวจสอบก่อนยืนยัน" })).toBeTruthy();
    expect(screen.queryByText("หลักฐานการจ่ายเงิน")).toBeNull();

    await user.click(screen.getByRole("button", { name: "จ่ายเงิน" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("จ่ายเงิน 12,500.00 บาท ให้ ร้านสมชาย จากบัญชี เงินสดหลัก");
    expect(mocks.payExpenseAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันจ่ายเงิน" }));
    await waitFor(() =>
      expect(mocks.payExpenseAction).toHaveBeenCalledWith({
        id: ID,
        payment: { paidOn: bangkokDate(new Date()), financialAccountId: CASH, method: "cash" },
      }),
    );
    expect(await screen.findByText("จ่ายเงินเรียบร้อยแล้ว")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("จ่ายเงิน 12,500.00 บาท ให้ ร้านสมชาย จากบัญชี เงินสดหลัก แล้ว");
    expect(screen.queryByText(/เหลือน้อยกว่ายอดที่จ่าย/)).toBeNull();
  });

  it("a transfer cannot be paid until proof is attached, and the proof goes up as payment_proof", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /โอนเงิน/, /บัญชีออมทรัพย์/);
    await next(user);
    const pay = screen.getByRole("button", { name: "จ่ายเงิน" }) as HTMLButtonElement;
    expect(pay.disabled).toBe(true);

    await user.upload(screen.getByLabelText("เลือกไฟล์หลักฐาน"), new File(["%PDF-1.4"], "สลิป.pdf", { type: "application/pdf" }));
    await screen.findByText("สลิป.pdf");
    const body = mocks.fetch.mock.calls[0]?.[1]?.body as FormData;
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(`/app/expenses/${ID}/files`);
    expect(body.get("kind")).toBe("payment_proof");
    expect((screen.getByRole("button", { name: "จ่ายเงิน" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a cheque shows its number on the summary and sends it with the payment", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /เช็ค/, /เงินสดหลัก/);
    await user.type(screen.getByLabelText("เลขที่เช็ค"), "0012345");
    await next(user);
    expect(screen.getByText("0012345")).toBeTruthy();
    await user.upload(screen.getByLabelText("เลือกไฟล์หลักฐาน"), new File(["%PDF-1.4"], "เช็ค.pdf", { type: "application/pdf" }));
    await screen.findByText("เช็ค.pdf");
    await user.click(screen.getByRole("button", { name: "จ่ายเงิน" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันจ่ายเงิน" }));
    await waitFor(() =>
      expect(mocks.payExpenseAction).toHaveBeenCalledWith({
        id: ID,
        payment: { paidOn: bangkokDate(new Date()), financialAccountId: CASH, method: "cheque", chequeNo: "0012345" },
      }),
    );
  });

  it("keeps a low-balance warning on screen after paying", async () => {
    mocks.payExpenseAction.mockResolvedValue({ ok: true, warnings: ["ACCOUNT_BALANCE_LOW"] });
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /^เงินสด(?!หลัก)/, /เงินสดหลัก/);
    await next(user);
    await user.click(screen.getByRole("button", { name: "จ่ายเงิน" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันจ่ายเงิน" }));
    expect(await screen.findByText(/เหลือน้อยกว่ายอดที่จ่าย/)).toBeTruthy();
    expect(screen.getByText("จ่ายเงินเรียบร้อยแล้ว")).toBeTruthy();
  });

  it("pays once even when the confirm button is pressed twice quickly", async () => {
    let finish: (value: { ok: true; warnings: [] }) => void = () => {};
    mocks.payExpenseAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /^เงินสด(?!หลัก)/, /เงินสดหลัก/);
    await next(user);
    await user.click(screen.getByRole("button", { name: "จ่ายเงิน" }));
    const confirm = within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันจ่ายเงิน" });
    await user.dblClick(confirm);
    expect(mocks.payExpenseAction).toHaveBeenCalledTimes(1);
    finish({ ok: true, warnings: [] });
    expect(await screen.findByText("จ่ายเงินเรียบร้อยแล้ว")).toBeTruthy();
    expect(mocks.payExpenseAction).toHaveBeenCalledTimes(1);
  });

  it("shows a refused payment as a persistent error and stays on the step", async () => {
    mocks.payExpenseAction.mockResolvedValue({ ok: false, message: "เงินในวัตถุประสงค์นี้ไม่พอ" });
    const user = userEvent.setup();
    renderWizard();
    await fillStepOne(user, /^เงินสด(?!หลัก)/, /เงินสดหลัก/);
    await next(user);
    await user.click(screen.getByRole("button", { name: "จ่ายเงิน" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันจ่ายเงิน" }));
    expect((await screen.findByRole("alert")).textContent).toContain("เงินในวัตถุประสงค์นี้ไม่พอ");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("ขั้นที่ 2 จาก 2")).toBeTruthy();
  });
});
