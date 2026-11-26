// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestExpenseReversalAction: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/(app)/app/(guarded)/expenses/actions", () => ({
  requestExpenseReversalAction: mocks.requestExpenseReversalAction,
}));

import { ReverseForm } from "@/app/(app)/app/(guarded)/expenses/[id]/reverse/ReverseForm";

const ID = "66666666-6666-4666-8666-666666666666";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestExpenseReversalAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

const renderForm = () => render(<ReverseForm expenseId={ID} payee="ร้านสมชาย" total="12,500.00" />);

describe("cancel-payment form", () => {
  it("requires a reason before the confirm dialog opens", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    expect(screen.getByText("กรุณาบอกเหตุผลที่ขอยกเลิกรายการ")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.requestExpenseReversalAction).not.toHaveBeenCalled();
  });

  it("restates the payee and amount in the dialog and sends the request once confirmed", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("เหตุผลที่ขอยกเลิกรายการ"), "จ่ายผิดคน");
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ขอยกเลิกรายจ่ายให้ ร้านสมชาย รวม 12,500.00 บาท");
    expect(mocks.requestExpenseReversalAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" }));
    await waitFor(() => expect(mocks.requestExpenseReversalAction).toHaveBeenCalledWith({ id: ID, reason: "จ่ายผิดคน" }));
    expect(await screen.findByText("ส่งคำขอยกเลิกรายการแล้ว")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("12,500.00");
  });

  it("shows a refused request as a persistent error and keeps the reason", async () => {
    mocks.requestExpenseReversalAction.mockResolvedValue({ ok: false, message: "มีคำขอยกเลิกรายการนี้ค้างอยู่แล้ว" });
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("เหตุผลที่ขอยกเลิกรายการ"), "จ่ายผิดคน");
    await user.click(screen.getByRole("button", { name: "ขอยกเลิกรายการ" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันขอยกเลิกรายการ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("มีคำขอยกเลิกรายการนี้ค้างอยู่แล้ว");
    expect((screen.getByLabelText("เหตุผลที่ขอยกเลิกรายการ") as HTMLInputElement).value).toBe("จ่ายผิดคน");
  });
});
