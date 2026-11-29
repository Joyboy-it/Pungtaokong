// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  createSaleDraftAction: vi.fn(),
  saveSaleAction: vi.fn(),
  actSaleAction: vi.fn(),
  searchBiddersAction: vi.fn(),
  searchProductsAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
}));
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createSaleDraftAction: mocks.createSaleDraftAction,
  saveSaleAction: mocks.saveSaleAction,
  actSaleAction: mocks.actSaleAction,
  searchBiddersAction: mocks.searchBiddersAction,
  searchProductsAction: mocks.searchProductsAction,
}));

import { SaleWizard } from "@/app/(app)/app/(guarded)/auction/sales/[id]/edit/SaleWizard";

const SALE_ID = "22222222-2222-4222-8222-222222222222";
const EVENT = { id: "33333333-3333-4333-8333-333333333333", name: "ประมูลปีใหม่", heldOn: "2026-11-01" };
const BIDDER = { id: "44444444-4444-4444-8444-444444444444", code: "BID-2026-0001", name: "คุณสมชาย ใจดี", phone: "0812345678" };
const PRODUCT = { id: "55555555-5555-4555-8555-555555555555", code: "P001", name: "พระบูชา", location: "อยุธยา", salePrice: "12500.00", unit: "องค์", stockQty: 3 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createSaleDraftAction.mockResolvedValue({ ok: true, id: SALE_ID });
  mocks.saveSaleAction.mockResolvedValue({ ok: true });
  mocks.actSaleAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

function renderNew() {
  return render(<SaleWizard events={[EVENT]} bidders={[BIDDER]} products={[PRODUCT]} cashAccounts={[]} />);
}

async function throughStep1(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("รอบประมูล"), EVENT.id);
  await user.click(screen.getByRole("radio", { name: /คุณสมชาย ใจดี/ }));
  await user.click(screen.getByRole("button", { name: "ถัดไป" }));
}

async function throughStep2(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("สินค้า"), PRODUCT.id);
  await user.click(screen.getByRole("button", { name: "ถัดไป" }));
}

describe("SaleWizard", () => {
  it("does not let the user skip step 1 without an event and a bidder, and creates nothing", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getAllByText("กรุณาเลือกรอบประมูล").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("กรุณาเลือกผู้ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("เลือกรอบประมูลและผู้ประมูล");
  });

  it("creates the draft at step 1 and says the draft is saved", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ระบุรายการสินค้า"));
    expect(mocks.createSaleDraftAction).toHaveBeenCalledWith({ eventId: EVENT.id, bidderId: BIDDER.id });
    expect(screen.getByRole("status").textContent).toContain("บันทึกร่างแล้ว");
  });

  it("shows visible labels on item fields, a decimal keypad for the price and flags missing values beside the field", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await screen.findByLabelText("สินค้า");
    expect(screen.getByLabelText("ราคา (บาท)").getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByLabelText("จำนวน")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("กรุณาเลือกสินค้า")).toBeTruthy();
    expect(screen.getByText("กรุณากรอกราคา")).toBeTruthy();
    expect(mocks.saveSaleAction).not.toHaveBeenCalled();
  });

  it("adds and removes item rows and keeps the running total", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await user.type(await screen.findByLabelText("ราคา (บาท)"), "1000");
    await user.click(screen.getByRole("button", { name: "เพิ่มรายการ" }));
    const prices = screen.getAllByLabelText("ราคา (บาท)");
    expect(prices).toHaveLength(2);
    await user.type(prices[1], "250.50");
    expect(screen.getByText(/รวม 1,250\.50 บาท/)).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "ลบรายการ" })[1]);
    expect(screen.getAllByLabelText("ราคา (บาท)")).toHaveLength(1);
  });

  it("defaults the due date to the auction date + 14 days, then shows a review step before submitting", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await screen.findByLabelText("สินค้า");
    await throughStep2(user);

    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("วันครบกำหนดชำระ"));
    expect(mocks.saveSaleAction).toHaveBeenCalledWith({
      id: SALE_ID,
      settlement: "installment",
      items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 1 }],
    });
    expect((screen.getByLabelText("วันครบกำหนดชำระ") as HTMLInputElement).value).toBe("2026-11-15");

    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ตรวจสอบก่อนยืนยัน"));
    expect(mocks.saveSaleAction).toHaveBeenLastCalledWith({ id: SALE_ID, dueOn: "2026-11-15", note: "" });
    expect(screen.getByText("คุณสมชาย ใจดี")).toBeTruthy();
    expect(screen.getByText(/พระบูชา/)).toBeTruthy();
    expect(screen.getAllByText(/12,500\.00 บาท/).length).toBeGreaterThanOrEqual(2);
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("submits only after the confirm dialog and then opens the sale page", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await screen.findByLabelText("สินค้า");
    await throughStep2(user);
    await screen.findByLabelText("วันครบกำหนดชำระ");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await user.click(await screen.findByRole("button", { name: "ส่งตรวจสอบ" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("คุณสมชาย ใจดี");
    expect(dialog.textContent).toContain("12,500.00 บาท");
    expect(mocks.actSaleAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/sales/${SALE_ID}`));
    expect(mocks.actSaleAction).toHaveBeenCalledWith({ id: SALE_ID, action: "submit" });
  });

  it("rejects a due date before the auction date and stays on the step", async () => {
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await screen.findByLabelText("สินค้า");
    await throughStep2(user);
    const due = await screen.findByLabelText("วันครบกำหนดชำระ");
    await user.clear(due);
    await user.type(due, "2026-10-01");
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("วันครบกำหนดต้องไม่ก่อนวันที่ประมูล")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("วันครบกำหนดชำระ");
  });

  it("shows the server message and keeps the user on the step when saving fails", async () => {
    mocks.saveSaleAction.mockResolvedValue({ ok: false, message: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" });
    const user = userEvent.setup();
    renderNew();
    await throughStep1(user);
    await screen.findByLabelText("สินค้า");
    await throughStep2(user);
    expect(await screen.findByText("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ระบุรายการสินค้า");
  });

  it("opens a sent-back draft at the items step with the parties locked", () => {
    render(
      <SaleWizard
        events={[]}
        bidders={[]}
        products={[PRODUCT]}
        cashAccounts={[]}
        draft={{
          id: SALE_ID,
          event: EVENT,
          bidder: BIDDER,
          items: [{ productId: PRODUCT.id, description: "พระบูชา", price: "12500.00", quantity: 1, note: null }],
          dueOn: "2026-11-20",
          note: null,
          settlement: "installment",
          cashAccountId: null,
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ระบุรายการสินค้า");
    expect((screen.getByLabelText("สินค้า") as HTMLSelectElement).value).toBe(PRODUCT.id);
    expect((screen.getByLabelText("ราคา (บาท)") as HTMLInputElement).value).toBe("12,500.00");
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
  });
});
