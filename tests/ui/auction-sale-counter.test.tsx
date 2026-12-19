// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  createSaleDraftAction: vi.fn(),
  saveSaleAction: vi.fn(),
  postSaleDirectAction: vi.fn(),
  searchBiddersAction: vi.fn(),
  createBidderAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh, replace: vi.fn() }),
}));
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  createSaleDraftAction: mocks.createSaleDraftAction,
  saveSaleAction: mocks.saveSaleAction,
  postSaleDirectAction: mocks.postSaleDirectAction,
  searchBiddersAction: mocks.searchBiddersAction,
  createBidderAction: mocks.createBidderAction,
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
  mocks.postSaleDirectAction.mockResolvedValue({ ok: true, status: "posted", docNumber: "SAL-2026-0001" });
});
afterEach(cleanup);

type User = ReturnType<typeof userEvent.setup>;

function renderNew() {
  return render(<SaleCounter backHref="/app/auction" bidders={[BIDDER]} products={[PRODUCT]} cashAccounts={[CASH]} />);
}

const tile = () => screen.getByRole("button", { name: /พระบูชา/ });
const total = () => document.getElementById("sale-total")?.textContent ?? "";

async function setDate(user: User, day: string) {
  const date = screen.getByLabelText("วันที่ประมูล");
  await user.clear(date);
  await user.type(date, day);
}

const bidderBox = () => screen.getByRole("combobox", { name: "ผู้ประมูล" });

/** เปิดช่องผู้ประมูลแล้วเลือกจากรายการที่ขึ้นมา */
async function pickBidder(user: User, name: RegExp = /คุณสมชาย ใจดี/) {
  await user.click(bidderBox());
  await user.click(await screen.findByRole("option", { name }));
}

/** กรอกราคาที่ได้จากการประมูล ช่องเริ่มว่างเพราะไม่ได้เอาราคาจากทะเบียนสินค้า */
async function typePrice(user: User, amount = "12500") {
  await user.type(screen.getByLabelText("ราคา (บาท)"), amount);
}

async function chooseParties(user: User) {
  await setDate(user, HELD_ON);
  await pickBidder(user);
}

describe("SaleCounter", () => {
  it("adds a bill line with an empty price when a product is tapped, and a second line when tapped again", async () => {
    const user = userEvent.setup();
    renderNew();
    expect(tile().textContent).not.toContain("12,500");
    await user.click(tile());
    expect((screen.getByLabelText("ราคา (บาท)") as HTMLInputElement).value).toBe("");
    expect(total()).toContain("รวมทั้งสิ้น 0.00 บาท");
    await user.click(tile());
    expect(screen.getAllByLabelText("ราคา (บาท)")).toHaveLength(2);
    expect(total()).toContain("รวมทั้งสิ้น 0.00 บาท");
    await user.click(screen.getByRole("button", { name: "ลบบรรทัดที่ 2" }));
    expect(screen.getAllByLabelText("ราคา (บาท)")).toHaveLength(1);
  });

  it("shows visible labels and a decimal keypad on the line fields", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    expect(screen.getByLabelText("ราคา (บาท)").getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByLabelText("จำนวน")).toBeTruthy();
    expect(screen.queryByLabelText("หมายเหตุบรรทัดที่ 1")).toBeNull();
    await user.click(screen.getByRole("button", { name: "เพิ่มหมายเหตุบรรทัดที่ 1" }));
    expect(screen.getByLabelText("หมายเหตุบรรทัดที่ 1")).toBeTruthy();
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
    await typePrice(user);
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
    await pickBidder(user);
    await setDate(user, "2999-01-01");
    await user.click(tile());
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getAllByText("วันที่ประมูลต้องไม่เป็นวันในอนาคต").length).toBeGreaterThanOrEqual(1);
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();
  });

  it("lists what is missing instead of sending an empty bill, and creates nothing", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getByText("ยังกรอกไม่ครบ")).toBeTruthy();
    expect(screen.getAllByText("กรุณาเลือกผู้ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("กรุณาเพิ่มอย่างน้อยหนึ่งรายการ").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();
  });

  it("flags a missing price beside the line and does not send", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getAllByText("กรุณากรอกราคา").length).toBeGreaterThanOrEqual(1);
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();
  });

  it("asks for a cash account when the sale is paid in cash", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    await user.click(screen.getByRole("radio", { name: /เงินสดเต็มจำนวน/ }));
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getAllByText("กรุณาเลือกบัญชีเงินสด").length).toBeGreaterThanOrEqual(1);
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();
  });

  it("asks for an auction date when the field is cleared", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.clear(screen.getByLabelText("วันที่ประมูล"));
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getAllByText("กรุณาเลือกวันที่ประมูล").length).toBeGreaterThanOrEqual(1);
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
  });

  it("saves everything, then posts directly after the confirm dialog, and opens the printable bill page", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));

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
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "ยืนยันและพิมพ์บิล" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/app/auction/sales/${SALE_ID}/bill`));
    expect(mocks.postSaleDirectAction).toHaveBeenCalledWith({ id: SALE_ID });
  });

  it("shows the server message and does not open the confirm dialog when saving fails", async () => {
    mocks.saveSaleAction.mockResolvedValue({ ok: false, message: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" });
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(await screen.findByText("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.postSaleDirectAction).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("saves the draft on request and says so", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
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
    expect(screen.queryByLabelText("วันครบกำหนดชำระ")).toBeNull();
    expect(screen.queryByLabelText("วันที่ประมูล")).toBeNull();
    expect(screen.getAllByText("คุณสมชาย ใจดี").length).toBeGreaterThanOrEqual(1);

    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "2");
    await waitFor(() => expect(mocks.saveSaleAction).toHaveBeenCalled(), { timeout: 4000 });
    expect(mocks.saveSaleAction).toHaveBeenLastCalledWith(expect.objectContaining({ id: SALE_ID, items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 2 }] }));
    expect(mocks.createSaleDraftAction).not.toHaveBeenCalled();
  });

  it("tells what was added to the bill and labels the line with สำหรับ instead of a place", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    expect(screen.getByText("เพิ่ม พระบูชา สำหรับ อยุธยา ลงบิลแล้ว (ในบิล 1 บรรทัด)")).toBeTruthy();
    expect(screen.getByRole("region", { name: "รายการที่ 1" }).textContent).toContain("สำหรับ อยุธยา");
    expect(screen.queryByText(/ไม่ระบุสถานที่/)).toBeNull();
  });

  it("shows a jump to the bill with the line count only once there is a line, and a way back to the products", async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderNew();
    expect(screen.queryByRole("button", { name: /ดูบิล/ })).toBeNull();
    await user.click(tile());
    await user.click(tile());
    await user.click(screen.getByRole("button", { name: "ดูบิล (2)" }));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect((scroll.mock.contexts[0] as HTMLElement).id).toBe("section-lines");
    await user.click(screen.getByRole("button", { name: "กลับไปเลือกสินค้า" }));
    expect((scroll.mock.contexts[1] as HTMLElement).id).toBe("section-pick");
  });

  it("changes the quantity with the เพิ่ม and ลด buttons and keeps the totals in step, never going below 1", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    await typePrice(user);
    const qty = () => screen.getByLabelText("จำนวน") as HTMLInputElement;
    const less = screen.getByRole("button", { name: "ลดจำนวนบรรทัดที่ 1" }) as HTMLButtonElement;
    expect(qty().value).toBe("1");
    expect(less.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "เพิ่มจำนวนบรรทัดที่ 1" }));
    expect(qty().value).toBe("2");
    expect(less.disabled).toBe(false);
    expect(total()).toContain("รวมทั้งสิ้น 25,000.00 บาท");
    expect(within(screen.getByRole("region", { name: "รายการที่ 1" })).getByText("25,000.00 บาท")).toBeTruthy();

    await user.click(less);
    expect(qty().value).toBe("1");
    expect(less.disabled).toBe(true);
    expect(total()).toContain("รวมทั้งสิ้น 12,500.00 บาท");
  });

  it("still lets the quantity be typed, flags a quantity below 1 on its line, and เพิ่ม repairs it", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    await typePrice(user);
    const qty = screen.getByLabelText("จำนวน") as HTMLInputElement;
    await user.clear(qty);
    await user.type(qty, "0");
    await user.click(screen.getByRole("button", { name: "บันทึกและพิมพ์บิล" }));
    expect(screen.getAllByText("กรุณากรอกจำนวนอย่างน้อย 1").length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: "เพิ่มจำนวนบรรทัดที่ 1" }));
    expect(qty.value).toBe("1");
    await user.clear(qty);
    await user.type(qty, "5");
    expect(total()).toContain("รวมทั้งสิ้น 62,500.00 บาท");
  });

  it("keeps the line note out of sight until asked for, and sends it with the draft", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    expect(screen.queryByLabelText("หมายเหตุบรรทัดที่ 1")).toBeNull();
    await user.click(screen.getByRole("button", { name: "เพิ่มหมายเหตุบรรทัดที่ 1" }));
    await user.type(screen.getByLabelText("หมายเหตุบรรทัดที่ 1"), "ถวายที่ศาล");
    await waitFor(
      () => expect(mocks.saveSaleAction).toHaveBeenLastCalledWith(expect.objectContaining({ items: [{ productId: PRODUCT.id, price: "12500.00", quantity: 1, note: "ถวายที่ศาล" }] })),
      { timeout: 4000 },
    );
  });

  it("opens the note of a draft line that already has one, without the เพิ่มหมายเหตุ button", () => {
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
          items: [{ productId: PRODUCT.id, description: "พระบูชา", location: "อยุธยา", price: "12500.00", quantity: 1, note: "ฝากส่ง" }],
          dueOn: "2026-11-20",
          note: null,
          settlement: "installment",
          cashAccountId: null,
        }}
      />,
    );
    expect((screen.getByLabelText("หมายเหตุบรรทัดที่ 1") as HTMLInputElement).value).toBe("ฝากส่ง");
    expect(screen.queryByRole("button", { name: /เพิ่มหมายเหตุ/ })).toBeNull();
  });

  it("puts the auction date and the bidder in a bar of their own above the products and the bill", () => {
    renderNew();
    const party = screen.getByRole("region", { name: "วันที่ประมูลและผู้ชนะ" });
    const pick = screen.getByRole("region", { name: "เลือกสินค้า" });
    expect(within(party).getByLabelText("วันที่ประมูล")).toBeTruthy();
    expect(within(party).getByRole("combobox", { name: "ผู้ประมูล" })).toBeTruthy();
    expect(party.compareDocumentPosition(pick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const ticket = screen.getByRole("complementary", { name: "ใบรายการ" });
    expect(within(ticket).queryByLabelText("วันที่ประมูล")).toBeNull();
    expect(within(ticket).queryByRole("combobox")).toBeNull();
  });

  it("folds the chosen bidder into the same box, and opens the list again by clicking it before the draft exists", async () => {
    const user = userEvent.setup();
    renderNew();
    await pickBidder(user);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณสมชาย ใจดี");
    expect(screen.getByText("BID-2026-0001 · 0812345678")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "เปลี่ยนผู้ประมูล" })).toBeNull();
    await user.click(bidderBox());
    expect(screen.getByRole("option", { name: /คุณสมชาย ใจดี/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("makes the date and the bidder read-only, with no change button, once the draft exists", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    await waitFor(() => expect(mocks.createSaleDraftAction).toHaveBeenCalled(), { timeout: 4000 });
    await waitFor(() => expect(screen.getByText(/เปลี่ยนวันที่ประมูลหรือผู้ประมูลไม่ได้/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: "เปลี่ยนผู้ประมูล" })).toBeNull();
    expect(screen.queryByLabelText("วันที่ประมูล")).toBeNull();
    expect(screen.getAllByText("คุณสมชาย ใจดี").length).toBeGreaterThanOrEqual(1);
  });

  it("groups how the money is received in one box at the end of the bill and no longer repeats a summary", async () => {
    const user = userEvent.setup();
    renderNew();
    const box = screen.getByRole("region", { name: "การรับเงิน" });
    expect(within(box).getByRole("radio", { name: /ผ่อนชำระ/ })).toBeTruthy();
    expect(within(box).queryByLabelText("วันครบกำหนดชำระ")).toBeNull();
    expect(within(box).queryByRole("button", { name: "+14 วัน" })).toBeNull();
    expect(within(box).getByLabelText("หมายเหตุ")).toBeTruthy();
    expect(within(box).queryByLabelText("บัญชีเงินสด")).toBeNull();
    await user.click(within(box).getByRole("radio", { name: /เงินสดเต็มจำนวน/ }));
    expect(within(box).getByLabelText("บัญชีเงินสด")).toBeTruthy();
    expect(screen.queryByText("สรุปก่อนส่ง")).toBeNull();
    expect(within(screen.getByRole("complementary", { name: "ใบรายการ" })).getByRole("region", { name: "การรับเงิน" })).toBe(box);
  });

  it("passes the frequently sold products to the board as a ขายบ่อย filter button, not a separate section", () => {
    render(<SaleCounter backHref="/app/auction" bidders={[BIDDER]} products={[PRODUCT]} cashAccounts={[CASH]} frequentIds={[PRODUCT.id]} />);
    expect(screen.getByRole("button", { name: "ขายบ่อย" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("group", { name: "สินค้าขายบ่อย" })).toBeNull();
  });

  it("lays the party out as two cards: the date, and one bidder box that is both the search and the chosen bidder", async () => {
    const user = userEvent.setup();
    renderNew();
    const party = screen.getByRole("region", { name: "วันที่ประมูลและผู้ชนะ" });
    expect(within(party).queryByLabelText("ค้นหาผู้ประมูล")).toBeNull();
    expect(within(party).queryByRole("button", { name: "ค้นหา" })).toBeNull();
    expect(within(party).queryByRole("radio")).toBeNull();
    expect(within(party).queryByRole("listbox")).toBeNull();
    expect(bidderBox().getAttribute("aria-expanded")).toBe("false");
    await user.click(bidderBox());
    expect(bidderBox().getAttribute("aria-expanded")).toBe("true");
    expect(within(party).getByRole("listbox")).toBeTruthy();
    expect(within(party).getByRole("button", { name: "เพิ่มผู้ประมูลใหม่" })).toBeTruthy();
  });

  it("finds bidders while typing, with no search button, and fills the box with the one picked", async () => {
    const other = { id: "77777777-7777-4777-8777-777777777777", code: "BID-2026-0002", name: "คุณมานี มีสุข", phone: "0899999999" };
    mocks.searchBiddersAction.mockResolvedValue({ ok: true, rows: [other] });
    const user = userEvent.setup();
    renderNew();
    await user.type(bidderBox(), "มานี");
    await user.click(await screen.findByRole("option", { name: /คุณมานี มีสุข/ }));
    expect(mocks.searchBiddersAction).toHaveBeenLastCalledWith({ q: "มานี" });
    expect(mocks.searchBiddersAction).toHaveBeenCalledTimes(1);
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณมานี มีสุข");
    expect(screen.getByText("BID-2026-0002 · 0899999999")).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("picks with the keyboard: arrows and Enter, or Enter alone when one result is left", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(bidderBox());
    await user.keyboard("{ArrowDown}{Enter}");
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณสมชาย ใจดี");
    const other = { id: "77777777-7777-4777-8777-777777777777", code: "BID-2026-0002", name: "คุณมานี มีสุข", phone: null };
    mocks.searchBiddersAction.mockResolvedValue({ ok: true, rows: [other] });
    await user.clear(bidderBox());
    await user.type(bidderBox(), "มานี");
    await screen.findByRole("option", { name: /คุณมานี มีสุข/ });
    await user.keyboard("{Enter}");
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณมานี มีสุข");
  });

  it("puts the chosen name back and closes the list on Escape or when leaving the box with other text typed", async () => {
    const user = userEvent.setup();
    renderNew();
    await pickBidder(user);
    mocks.searchBiddersAction.mockResolvedValue({ ok: true, rows: [] });
    await user.clear(bidderBox());
    await user.type(bidderBox(), "xyz");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณสมชาย ใจดี");
    await user.type(bidderBox(), "abc");
    await user.tab();
    await user.tab();
    expect((bidderBox() as HTMLInputElement).value).toBe("คุณสมชาย ใจดี");
  });

  it("says nothing was found and keeps the add-bidder action, and says so when the search itself fails", async () => {
    mocks.searchBiddersAction.mockResolvedValueOnce({ ok: true, rows: [] });
    const user = userEvent.setup();
    renderNew();
    await user.type(bidderBox(), "ไม่มี");
    expect(await screen.findByText(/ไม่พบผู้ประมูลที่ตรงกับ/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /เพิ่ม “ไม่มี” เป็นผู้ประมูลใหม่/ })).toBeTruthy();
    mocks.searchBiddersAction.mockResolvedValueOnce({ ok: false, message: "ค้นหาไม่สำเร็จ" });
    await user.type(bidderBox(), "x");
    expect(await screen.findByText("ค้นหาไม่สำเร็จ")).toBeTruthy();
  });

  it("opens a popup to create a new bidder, pre-fills unmatched search text, and selects the created bidder immediately", async () => {
    mocks.searchBiddersAction.mockResolvedValueOnce({ ok: true, rows: [] });
    mocks.createBidderAction.mockResolvedValueOnce({
      ok: true,
      id: "88888888-8888-4888-8888-888888888888",
      code: "PTY-2026-0099",
      name: "ร้านทองดี",
      phone: "0891112222",
    });
    const user = userEvent.setup();
    renderNew();

    // Open popup directly from the toolbar button and validate empty name
    await user.click(screen.getByRole("button", { name: "เพิ่มผู้ประมูลใหม่" }));
    const dialog = screen.getByRole("dialog", { name: "เพิ่มผู้ประมูลใหม่" });
    await user.click(within(dialog).getByRole("button", { name: "บันทึกและเลือกผู้ประมูล" }));
    expect(within(dialog).getByRole("alert").textContent).toContain("กรุณากรอกชื่อหรือชื่อร้าน");
    expect(mocks.createBidderAction).not.toHaveBeenCalled();

    // Close popup with Escape
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    // Search unmatched name -> click contextual add button -> name is pre-filled
    await user.type(bidderBox(), "ร้านทองดี");
    await user.click(await screen.findByRole("button", { name: /เพิ่ม “ร้านทองดี” เป็นผู้ประมูลใหม่/ }));
    const dialog2 = screen.getByRole("dialog", { name: "เพิ่มผู้ประมูลใหม่" });
    expect((within(dialog2).getByLabelText(/ชื่อหรือบริษัท\/ร้านค้า/) as HTMLInputElement).value).toBe("ร้านทองดี");

    await user.click(within(dialog2).getByText("บริษัทหรือร้านค้า"));
    await user.type(within(dialog2).getByLabelText("เบอร์โทรศัพท์"), "0891112222");
    await user.click(within(dialog2).getByRole("button", { name: "บันทึกและเลือกผู้ประมูล" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.createBidderAction).toHaveBeenCalledWith({
      kind: "company",
      name: "ร้านทองดี",
      phone: "0891112222",
    });
    expect((bidderBox() as HTMLInputElement).value).toBe("ร้านทองดี");
    expect(screen.getByText("PTY-2026-0099 · 0891112222")).toBeTruthy();
  });

  it("drops the bidder box once the draft exists", async () => {
    const user = userEvent.setup();
    renderNew();
    await chooseParties(user);
    await user.click(tile());
    await typePrice(user);
    await waitFor(() => expect(mocks.createSaleDraftAction).toHaveBeenCalled(), { timeout: 4000 });
    await waitFor(() => expect(screen.getByText(/เปลี่ยนวันที่ประมูลหรือผู้ประมูลไม่ได้/)).toBeTruthy());
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("shows the minus and plus as icon-only buttons that are named in Thai for screen readers", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    expect(screen.getByRole("button", { name: "ลดจำนวนบรรทัดที่ 1" }).textContent).toBe("");
    expect(screen.getByRole("button", { name: "เพิ่มจำนวนบรรทัดที่ 1" }).textContent).toBe("");
  });

  it("keeps the total, บันทึกร่าง and บันทึกและพิมพ์บิล under the payment section inside the unified receipt", async () => {
    renderNew();
    const ticket = screen.getByRole("complementary", { name: "ใบรายการ" });
    const payment = within(ticket).getByRole("region", { name: "การรับเงิน" });
    const save = within(ticket).getByRole("button", { name: "บันทึกร่าง" });
    expect(within(ticket).getByRole("button", { name: "บันทึกและพิมพ์บิล" })).toBeTruthy();
    expect(total()).toBe("รวมทั้งสิ้น 0.00 บาท");
    expect(ticket.contains(document.getElementById("sale-total"))).toBe(true);
    expect(payment.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("moves focus to the next empty price field on Enter, then back to product search when all prices are filled", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(tile());
    await user.click(tile());
    const prices = screen.getAllByLabelText("ราคา (บาท)");
    expect(prices).toHaveLength(2);

    await user.click(prices[0] as HTMLElement);
    await user.type(prices[0] as HTMLElement, "5000{Enter}");
    expect(document.activeElement).toBe(prices[1]);

    await user.type(prices[1] as HTMLElement, "7500{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "ค้นหาสินค้า" }));
  });
});
