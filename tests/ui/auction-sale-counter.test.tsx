// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  createSaleDraftAction: vi.fn(),
  saveSaleAction: vi.fn(),
  actSaleAction: vi.fn(),
  searchBiddersAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
}));
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createSaleDraftAction: mocks.createSaleDraftAction,
  saveSaleAction: mocks.saveSaleAction,
  actSaleAction: mocks.actSaleAction,
  searchBiddersAction: mocks.searchBiddersAction,
}));

import { SaleCounter } from "@/app/(app)/app/(guarded)/auction/sales/SaleCounter";

const SALE_ID = "22222222-2222-4222-8222-222222222222";
const HELD_ON = "2026-11-01";
const BIDDER = { id: "44444444-4444-4444-8444-444444444444", code: "BID-2026-0001", name: "คุณสมชาย ใจดี", phone: "0812345678" };
const PRODUCT = { id: "55555555-5555-4555-8555-555555555555", code: "P001", name: "พระบูชา", location: "อยุธยา", salePrice: "12500.00", unit: "องค์", stockQty: 3 };
const CASH = { id: "66666666-6666-4666-8666-666666666666", name: "เงินสดหน้าร้าน" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createSaleDraftAction.mockResolvedValue({ ok: true, id: SALE_ID });
  mocks.saveSaleAction.mockResolvedValue({ ok: true });
  mocks.actSaleAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

type User = ReturnType<typeof userEvent.setup>;

function renderNew() {
  return render(<SaleCounter backHref="/app/auction" bidders={[BIDDER]} products={[PRODUCT]} cashAccounts={[CASH]} />);
}

const tile = () => screen.getByRole("button", { name: /พระบูชา/ });

async function setDate(user: User, day: string) {
  const date = screen.getByLabelText("วันที่ประมูล");
  await user.clear(date);
  await user.type(date, day);
}

async function chooseParties(user: User) {
  await setDate(user, HELD_ON);
  await user.click(screen.getByRole("radio", { name: /คุณสมชาย ใจดี/ }));
}

describe("SaleCounter", () => {
  it("adds a bill line with the register price when a product is tapped, and a second line when tapped again", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    expect((screen.getByLabelText("ราคา (บาท)") as HTMLInputElement).value).toBe("12,500.00");
    expect(screen.getAllByText(/รวม 12,500\.00 บาท/).length).toBeGreaterThanOrEqual(1);
    await user.click(tile());
    expect(screen.getAllByLabelText("ราคา (บาท)")).toHaveLength(2);
    expect(screen.getAllByText(/รวม 25,000\.00 บาท/).length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: "ลบบรรทัดที่ 2" }));
    expect(screen.getAllByLabelText("ราคา (บาท)")).toHaveLength(1);
  });

  it("shows visible labels and a decimal keypad on the line fields", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    expect(screen.getByLabelText("ราคา (บาท)").getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByLabelText("จำนวน")).toBeTruthy();
    expect(screen.getByLabelText("หมายเหตุ (ไม่บังคับ)")).toBeTruthy();
  });

  it("creates nothing while the auction date or the bidder is still missing", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    expect(mocks.saveSaleAction).not.toHaveBeenCalled();
  });

  it("saves the draft by itself once the auction date, the bidder and one valid line exist", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await waitFor(() => expect(mocks.saveSaleAction).toHaveBeenCalled(), { timeout: 4000 });
    expect(mocks.createSaleDraftAction).toHaveBeenCalledWith({ bidderId: BIDDER.id, heldOn: HELD_ON });
    expect(mocks.saveSaleAction).toHaveBeenLastCalledWith({
      id: SALE_ID,
      items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 1 }],
      note: "",
      settlement: "installment",
      dueOn: "2026-11-15",
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("บันทึกร่างแล้ว"));
    expect(screen.getByText(/เปลี่ยนวันที่ประมูลหรือผู้ประมูลไม่ได้/)).toBeTruthy();
  });

  it("does not create a draft for an auction date in the future and says so on submit", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("radio", { name: /คุณสมชาย ใจดี/ }));
    await setDate(user, "2999-01-01");
    await user.click(tile());
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("วันที่ประมูลต้องไม่เป็นวันในอนาคต").length).toBeGreaterThanOrEqual(1);
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("lists what is missing instead of sending an empty bill, and creates nothing", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getByText("ยังกรอกไม่ครบ")).toBeTruthy();
    expect(screen.getAllByText("กรุณาเลือกผู้ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("กรุณาเพิ่มอย่างน้อยหนึ่งรายการ").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("flags a missing price beside the line and does not send", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.clear(screen.getByLabelText("ราคา (บาท)"));
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("กรุณากรอกราคา").length).toBeGreaterThanOrEqual(1);
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("asks for a cash account when the sale is paid in cash", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.click(screen.getByRole("radio", { name: /เงินสดเต็มจำนวน/ }));
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("กรุณาเลือกบัญชีเงินสด").length).toBeGreaterThanOrEqual(1);
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("rejects a due date before the auction date", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    const due = screen.getByLabelText("วันครบกำหนดชำระ");
    await user.clear(due);
    await user.type(due, "2026-10-01");
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("วันครบกำหนดต้องไม่ก่อนวันที่ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
  });

  it("asks for an auction date when the field is cleared", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.clear(screen.getByLabelText("วันที่ประมูล"));
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(screen.getAllByText("กรุณาเลือกวันที่ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
  });

  it("defaults the due date to the auction date + 14 days and follows the date until it is edited", async () => {
    const user = userEvent.setup();
    renderNew();
    await setDate(user, HELD_ON);
    expect((screen.getByLabelText("วันครบกำหนดชำระ") as HTMLInputElement).value).toBe("2026-11-15");
  });

  it("saves everything, then submits only after the confirm dialog, and opens the sale page", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("คุณสมชาย ใจดี");
    expect(dialog.textContent).toContain("12,500.00 บาท");
    expect(mocks.saveSaleAction).toHaveBeenLastCalledWith({
      id: SALE_ID,
      items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 1 }],
      settlement: "installment",
      dueOn: "2026-11-15",
      note: "",
    });
    expect(mocks.actSaleAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/sales/${SALE_ID}`));
    expect(mocks.actSaleAction).toHaveBeenCalledWith({ id: SALE_ID, action: "submit" });
  });

  it("shows the server message and does not open the confirm dialog when saving fails", async () => {
    mocks.saveSaleAction.mockResolvedValue({ ok: false, message: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" });
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    expect(await screen.findByText("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.actSaleAction).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("saves the draft on request and says so", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: "บันทึกร่าง" }));
    await waitFor(() => expect(mocks.saveSaleAction).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("บันทึกร่างแล้ว"));
  });

  it("opens a sent-back draft with its lines and the parties locked, and creates nothing new", async () => {
    const user = userEvent.setup();
    render(
      <SaleCounter
        backHref={`/app/auction/sales/${SALE_ID}`}
        bidders={[]}
        products={[PRODUCT]}
        cashAccounts={[CASH]}
        draft={{
          id: SALE_ID,
          heldOn: HELD_ON,
          bidder: BIDDER,
          items: [{ productId: PRODUCT.id, description: "พระบูชา", location: "อยุธยา", price: "12500.00", quantity: 1, note: null }],
          dueOn: "2026-11-20",
          note: null,
          settlement: "installment",
          cashAccountId: null,
        }}
      />,
    );
    expect((screen.getByLabelText("ราคา (บาท)") as HTMLInputElement).value).toBe("12,500.00");
    expect((screen.getByLabelText("วันครบกำหนดชำระ") as HTMLInputElement).value).toBe("2026-11-20");
    expect(screen.queryByLabelText("วันที่ประมูล")).toBeNull();
    expect(screen.getAllByText("คุณสมชาย ใจดี").length).toBeGreaterThanOrEqual(1);

    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "2");
    await waitFor(() => expect(mocks.saveSaleAction).toHaveBeenCalled(), { timeout: 4000 });
    expect(mocks.saveSaleAction).toHaveBeenLastCalledWith(expect.objectContaining({ id: SALE_ID, items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 2 }] }));
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
  });
});
