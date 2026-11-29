// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpensePreview } from "@/modules/expenses";

const mocks = vi.hoisted(() => ({
  createExpenseDraftAction: vi.fn(),
  saveExpenseDraftAction: vi.fn(),
  previewExpenseAction: vi.fn(),
  removeExpenseFileAction: vi.fn(),
  submitExpenseAction: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/(app)/app/(guarded)/expenses/actions", () => ({
  createExpenseDraftAction: mocks.createExpenseDraftAction,
  saveExpenseDraftAction: mocks.saveExpenseDraftAction,
  previewExpenseAction: mocks.previewExpenseAction,
  removeExpenseFileAction: mocks.removeExpenseFileAction,
  submitExpenseAction: mocks.submitExpenseAction,
}));

import { ExpenseWizard } from "@/app/(app)/app/(guarded)/expenses/[id]/edit/ExpenseWizard";
import { bangkokDate } from "@/lib/time";

const ID = "22222222-2222-4222-8222-222222222222";
const CATEGORIES = [
  { id: "c1", label: "ค่าวัสดุ" },
  { id: "c2", label: "ค่าเดินทาง" },
];
const CLEAN: ExpensePreview = { total: "1500.00", missing: [], flags: [], duplicates: [] };

const daysAgo = (n: number) => bangkokDate(new Date(Date.now() - n * 86_400_000));
type User = ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createExpenseDraftAction.mockResolvedValue({ ok: true, id: ID });
  mocks.saveExpenseDraftAction.mockResolvedValue({ ok: true });
  mocks.previewExpenseAction.mockResolvedValue({ ok: true, preview: CLEAN });
  mocks.removeExpenseFileAction.mockResolvedValue({ ok: true });
  mocks.submitExpenseAction.mockResolvedValue({ ok: true });
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, documentId: "d1" }) });
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hasText = (text: string | RegExp) => expect(screen.getAllByText(text).length).toBeGreaterThan(0);
const send = (user: User) => user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
const noticeDialog = () => screen.getByRole("alertdialog", { name: "ยังกรอกไม่ครบ" });
const save = (user: User) => user.click(screen.getByRole("button", { name: "บันทึกร่าง" }));

async function basics(user: User, o: { payee?: string; vendorRef?: string } = {}) {
  await user.type(screen.getByLabelText("ผู้รับเงิน"), o.payee ?? "ร้านสมชาย");
  if (o.vendorRef) await user.type(screen.getByLabelText("หมายเหตุ"), o.vendorRef);
}

function categoryButton(name: string) {
  return within(screen.getByRole("group", { name: "รายการหมวด" })).getByRole("button", { name });
}

async function lines(user: User, amount = "1500") {
  await user.click(categoryButton("ค่าวัสดุ"));
  await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), amount);
}

async function withFile(user: User) {
  const file = new File(["%PDF-1.4"], "ใบเสร็จ.pdf", { type: "application/pdf" });
  await user.upload(screen.getByLabelText("เลือกไฟล์"), file);
  await screen.findByText("ใบเสร็จ.pdf");
}

async function fill(user: User, o: { vendorRef?: string } = {}) {
  await basics(user, o);
  await lines(user);
  await withFile(user);
}

function renderWizard() {
  return render(<ExpenseWizard categories={CATEGORIES} />);
}

describe("header", () => {
  it("shows the backdated reason field only when the date is more than 7 days old", async () => {
    const user = userEvent.setup();
    renderWizard();
    const date = screen.getByLabelText("วันที่ของรายจ่าย");
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
    await user.clear(date);
    await user.type(date, daysAgo(7));
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
    await user.clear(date);
    await user.type(date, daysAgo(8));
    expect(screen.getByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeTruthy();
    await user.clear(date);
    await user.type(date, daysAgo(0));
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
  });

  it("starts on today's date for a new expense, without shortcut buttons", () => {
    renderWizard();
    expect((screen.getByLabelText("วันที่ของรายจ่าย") as HTMLInputElement).value).toBe(daysAgo(0));
    expect(screen.queryByRole("button", { name: "วันนี้" })).toBeNull();
  });

  it("requires payee, date and (when old) the reason, opening the notice popup without calling the server", async () => {
    const user = userEvent.setup();
    renderWizard();
    await send(user);
    hasText("กรุณากรอกชื่อผู้รับเงิน");
    await waitFor(() => expect(noticeDialog().contains(document.activeElement)).toBe(true));
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("ผู้รับเงิน"), "ร้าน");
    await user.clear(screen.getByLabelText("วันที่ของรายจ่าย"));
    await user.type(screen.getByLabelText("วันที่ของรายจ่าย"), daysAgo(20));
    await send(user);
    hasText("กรุณาบอกเหตุผลที่บันทึกย้อนหลัง");
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("lists every missing item in a popup, and a link closes it and focuses that field", async () => {
    const user = userEvent.setup();
    renderWizard();
    await send(user);
    await user.click(within(noticeDialog()).getByRole("link", { name: "กรุณากรอกชื่อผู้รับเงิน" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ผู้รับเงิน")));
  });

  it("closes the popup with the กลับไปแก้ไข button", async () => {
    const user = userEvent.setup();
    renderWizard();
    await send(user);
    await user.click(within(noticeDialog()).getByRole("button", { name: "กลับไปแก้ไข" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getAllByText("กรุณากรอกชื่อผู้รับเงิน").length).toBeGreaterThan(0);
  });

  it("creates the draft once and saves the header, showing บันทึกร่างแล้ว", async () => {
    const user = userEvent.setup();
    renderWizard();
    expect(screen.queryByText("บันทึกร่างแล้ว")).toBeNull();
    await basics(user, { vendorRef: "INV-1" });
    await save(user);
    expect(mocks.createExpenseDraftAction).toHaveBeenCalledTimes(1);
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledWith({
      id: ID,
      patch: { payee: "ร้านสมชาย", vendorRef: "INV-1", expenseDate: daysAgo(0), backdatedReason: null },
    });
    expect(screen.getByText("บันทึกร่างแล้ว")).toBeTruthy();
  });

  it("keeps the form open with a persistent message when saving fails", async () => {
    const user = userEvent.setup();
    mocks.saveExpenseDraftAction.mockResolvedValueOnce({ ok: false, message: "วันที่ต้องไม่เป็นวันในอนาคต" });
    renderWizard();
    await user.type(screen.getByLabelText("ผู้รับเงิน"), "ร้าน");
    await save(user);
    expect((await screen.findByRole("alert")).textContent).toContain("วันที่ต้องไม่เป็นวันในอนาคต");
    expect(screen.getByRole("heading", { name: "บันทึกรายจ่าย" })).toBeTruthy();
    expect(screen.queryByText("บันทึกร่างแล้ว")).toBeNull();
  });
});

describe("lines", () => {
  it("adds a second line for the same category and shows the running total on the ticket", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.click(categoryButton("ค่าวัสดุ"));
    expect((screen.getAllByLabelText("จำนวน") as HTMLInputElement[]).map((input) => input.value)).toEqual(["1", "1"]);
    const amounts = screen.getAllByLabelText("ราคาต่อหน่วย (บาท)");
    expect(amounts).toHaveLength(2);
    await user.type(amounts[0] as HTMLElement, "1000");
    await user.type(amounts[1] as HTMLElement, "250.50");
    expect(screen.getByText("รวม 1,250.50 บาท")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ลบบรรทัดที่ 2" }));
    expect(screen.getAllByLabelText("ราคาต่อหน่วย (บาท)")).toHaveLength(1);
    expect(screen.getByText("รวม 1,000.00 บาท")).toBeTruthy();
  });

  it("multiplies quantity by unit price per line and totals the lines", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "2.5");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "120");
    expect(screen.getByText("300.00 บาท")).toBeTruthy();
    expect(screen.getByText("รวม 300.00 บาท")).toBeTruthy();
  });

  it("rounds a line half up to two decimals", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "0.5");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "0.03");
    expect(screen.getByText("0.02 บาท")).toBeTruthy();
  });

  it("does not guess an empty quantity as 1", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "100");
    await send(user);
    hasText("กรุณากรอกจำนวน");
    expect(mocks.saveExpenseDraftAction).not.toHaveBeenCalled();
    await user.click(within(noticeDialog()).getByRole("button", { name: "กลับไปแก้ไข" }));
    await user.type(screen.getByLabelText("จำนวน"), "0");
    await send(user);
    hasText(/จำนวนไม่ถูกต้อง/);
    expect(mocks.saveExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("refuses a line whose total rounds to zero", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "0.001");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "0.01");
    await send(user);
    hasText("ยอดรวมของบรรทัดนี้ต้องมากกว่า 0.00 บาท ลองเพิ่มจำนวนหรือราคา");
    expect(mocks.saveExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("sending with no lines opens the notice popup and does not call the server", async () => {
    const user = userEvent.setup();
    renderWizard();
    await send(user);
    expect(screen.getAllByText("กรุณาเพิ่มอย่างน้อยหนึ่งรายการ").length).toBeGreaterThan(0);
    await waitFor(() => expect(noticeDialog().contains(document.activeElement)).toBe(true));
    expect(mocks.saveExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("rejects a missing or malformed unit price", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(categoryButton("ค่าวัสดุ"));
    await send(user);
    hasText("กรุณากรอกราคาต่อหน่วย");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "12ab");
    await send(user);
    hasText(/ราคาต่อหน่วยไม่ถูกต้อง/);
    await user.clear(screen.getByLabelText("ราคาต่อหน่วย (บาท)"));
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "0");
    await send(user);
    hasText("ราคาต่อหน่วยต้องมากกว่า 0");
    expect(mocks.saveExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("sends each amount in the database format", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user, "1,500.5");
    await save(user);
    expect(mocks.saveExpenseDraftAction).toHaveBeenLastCalledWith({
      id: ID,
      patch: {
        payee: "ร้านสมชาย",
        vendorRef: null,
        expenseDate: daysAgo(0),
        backdatedReason: null,
        lines: [{ categoryId: "c1", description: "", quantity: "1", unitPrice: "1500.50", amount: "1500.50" }],
      },
    });
  });

  it("sends quantity, unit price and the derived amount for a multi-unit line", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await user.click(categoryButton("ค่าวัสดุ"));
    await user.clear(screen.getByLabelText("จำนวน"));
    await user.type(screen.getByLabelText("จำนวน"), "2.5");
    await user.type(screen.getByLabelText("ราคาต่อหน่วย (บาท)"), "120");
    await save(user);
    expect(mocks.saveExpenseDraftAction).toHaveBeenLastCalledWith({
      id: ID,
      patch: expect.objectContaining({
        lines: [{ categoryId: "c1", description: "", quantity: "2.5", unitPrice: "120.00", amount: "300.00" }],
      }),
    });
  });
});

describe("evidence", () => {
  it("uploads a file, shows ดู and ถอดออก, and removing needs a reason", async () => {
    const user = userEvent.setup();
    renderWizard();
    await withFile(user);

    const body = mocks.fetch.mock.calls[0]?.[1]?.body as FormData;
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(`/app/expenses/${ID}/files`);
    expect(body.get("kind")).toBe("receipt");
    expect(screen.getByRole("link", { name: "ดู ใบเสร็จ.pdf" }).getAttribute("href")).toBe(`/app/expenses/${ID}/files/d1`);
    expect(screen.queryByLabelText("ไม่มีหลักฐาน")).toBeNull();

    await user.click(screen.getByRole("button", { name: "ถอดออก ใบเสร็จ.pdf" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "ยืนยันถอดไฟล์" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ถ่ายผิดใบ");
    await user.click(confirm);
    await waitFor(() =>
      expect(mocks.removeExpenseFileAction).toHaveBeenCalledWith({ id: ID, documentId: "d1", reason: "ถ่ายผิดใบ" }),
    );
    await waitFor(() => expect(screen.queryByText("ใบเสร็จ.pdf")).toBeNull());
    expect(screen.getByLabelText("ไม่มีหลักฐาน")).toBeTruthy();
  });

  it("offers both capture and pick buttons with the right file hints", () => {
    renderWizard();
    const camera = screen.getByLabelText("ถ่ายรูปใบเสร็จ") as HTMLInputElement;
    expect(camera.accept).toBe("image/*");
    expect(camera.getAttribute("capture")).toBe("environment");
    expect((screen.getByLabelText("เลือกไฟล์") as HTMLInputElement).accept).toBe("image/jpeg,image/png,application/pdf");
  });

  it("shows the server's message for a refused upload and keeps no file", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ ok: false, message: "รับเฉพาะไฟล์ JPEG, PNG และ PDF กรุณาเลือกไฟล์ใหม่" }) });
    renderWizard();
    await user.upload(screen.getByLabelText("เลือกไฟล์"), new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect((await screen.findByRole("alert")).textContent).toContain("รับเฉพาะไฟล์ JPEG");
    expect(screen.queryByText("ยังไม่มีไฟล์แนบ")).toBeNull();
  });

  it("needs a file, or ไม่มีหลักฐาน with a reason", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user);
    await send(user);
    expect(noticeDialog().textContent).toContain("กรุณาแนบหลักฐาน");
    await user.click(within(noticeDialog()).getByRole("button", { name: "กลับไปแก้ไข" }));

    await user.click(screen.getByLabelText("ไม่มีหลักฐาน"));
    await send(user);
    hasText("กรุณาบอกเหตุผลที่ไม่มีหลักฐาน");
    expect(mocks.previewExpenseAction).not.toHaveBeenCalled();
    await user.click(within(noticeDialog()).getByRole("button", { name: "กลับไปแก้ไข" }));

    await user.type(screen.getByLabelText("เหตุผลที่ไม่มีหลักฐาน"), "ร้านไม่ออกใบเสร็จ");
    await save(user);
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledWith({
      id: ID,
      patch: expect.objectContaining({ noEvidenceReason: "ร้านไม่ออกใบเสร็จ" }),
    });
  });
});

describe("ticket and submit", () => {
  it("shows the payee, line, total and file count on the ticket", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fill(user);
    const ticket = screen.getByRole("complementary", { name: "ใบรายการ" });
    expect(within(ticket).getByText("ร้านสมชาย")).toBeTruthy();
    expect(within(ticket).getByText("1")).toBeTruthy();
    expect(within(ticket).getByText("รวม 1,500.00 บาท")).toBeTruthy();
    expect(within(ticket).getByText("แนบไฟล์ 1 ไฟล์")).toBeTruthy();
  });

  it("lists duplicates and keeps ส่งตรวจสอบ disabled until the acknowledge reason is typed", async () => {
    const user = userEvent.setup();
    mocks.previewExpenseAction.mockResolvedValue({
      ok: true,
      preview: {
        ...CLEAN,
        flags: ["duplicate"],
        duplicates: [{ id: "e9", payee: "ร้านสมชาย", vendorRef: "INV-1", expenseDate: daysAgo(0), total: "1500.00", status: "posted", docNumber: "EXP-2569-0001" }],
      } satisfies ExpensePreview,
    });
    renderWizard();
    await fill(user, { vendorRef: "INV-1" });
    await send(user);
    expect(screen.getByText(/พบรายจ่ายที่อาจซ้ำ/)).toBeTruthy();
    expect(screen.getByText(/EXP-2569-0001/)).toBeTruthy();
    expect(screen.getByText(/อาจซ้ำกับรายการอื่น/)).toBeTruthy();
    const submit = screen.getByRole("button", { name: "ส่งตรวจสอบ" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await user.type(screen.getByLabelText("เหตุผลที่ยืนยันว่าไม่ซ้ำ"), "ซื้อคนละครั้ง");
    expect(submit.disabled).toBe(false);

    await user.click(submit);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    await screen.findByRole("heading", { name: "ส่งตรวจสอบเรียบร้อยแล้ว" });
    expect(mocks.saveExpenseDraftAction).toHaveBeenLastCalledWith({ id: ID, patch: { duplicateAckReason: "ซื้อคนละครั้ง" } });
  });

  it("blocks submission and says what is missing when the preview reports missing fields", async () => {
    const user = userEvent.setup();
    mocks.previewExpenseAction.mockResolvedValue({ ok: true, preview: { ...CLEAN, missing: ["lines"] } });
    renderWizard();
    await fill(user);
    await send(user);
    expect(screen.getByRole("alert").textContent).toContain("ยังกรอกไม่ครบ: รายการ");
    expect((screen.getByRole("button", { name: "ส่งตรวจสอบ" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the confirm dialog states the payee and total and does not submit until confirmed", async () => {
    const user = userEvent.setup();
    renderWizard();
    await fill(user);
    await send(user);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("ร้านสมชาย");
    expect(dialog.textContent).toContain("1,500.00 บาท");
    expect(mocks.submitExpenseAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "กลับไปแก้ไข" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.submitExpenseAction).not.toHaveBeenCalled();
  });

  it("a double click on the confirm button submits once, then shows the result page with a link to the list", async () => {
    const user = userEvent.setup();
    let release: (value: { ok: true }) => void = () => {};
    mocks.submitExpenseAction.mockReturnValue(new Promise((resolve) => (release = resolve)));
    renderWizard();
    await fill(user);
    await send(user);
    await user.dblClick(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    expect(mocks.submitExpenseAction).toHaveBeenCalledTimes(1);
    release({ ok: true });
    await screen.findByRole("heading", { name: "ส่งตรวจสอบเรียบร้อยแล้ว" });
    expect(screen.getByRole("status").textContent).toContain("ร้านสมชาย");
    expect(screen.getByRole("link", { name: "ไปที่รายการรายจ่าย" }).getAttribute("href")).toBe("/app/expenses");
  });

  it("shows the server's refusal as a persistent message and stays on the form", async () => {
    const user = userEvent.setup();
    mocks.submitExpenseAction.mockResolvedValue({ ok: false, message: "ยังไม่ได้ตั้งวงเงินอนุมัติ กรุณาแจ้งผู้ดูแลระบบ" });
    renderWizard();
    await fill(user);
    await send(user);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ยังไม่ได้ตั้งวงเงินอนุมัติ");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText("ผู้รับเงิน")).toBeTruthy();
  });
});

describe("resuming a draft", () => {
  it("fills every field from the draft, keeps the existing id and does not create another draft", async () => {
    const user = userEvent.setup();
    render(
      <ExpenseWizard
        categories={CATEGORIES}
        draft={{
          id: ID,
          payee: "ร้านเดิม",
          vendorRef: "R-9",
          expenseDate: daysAgo(2),
          backdatedReason: null,
          noEvidenceReason: null,
          lines: [{ categoryId: "c2", description: "ค่ารถ", quantity: "1", unitPrice: "2500.00" }],
          files: [{ id: "d7", fileName: "slip.pdf", kind: "receipt", size: 2048 }],
        }}
      />,
    );
    expect((screen.getByLabelText("ผู้รับเงิน") as HTMLInputElement).value).toBe("ร้านเดิม");
    expect((screen.getByLabelText("วันที่ของรายจ่าย") as HTMLInputElement).value).toBe(daysAgo(2));
    expect(within(screen.getByRole("complementary", { name: "ใบรายการ" })).getByText("ค่าเดินทาง")).toBeTruthy();
    expect((screen.getByLabelText("จำนวน") as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("ราคาต่อหน่วย (บาท)") as HTMLInputElement).value).toBe("2,500.00");
    expect(within(screen.getByRole("complementary", { name: "ใบรายการ" })).getByText("2,500.00 บาท")).toBeTruthy();
    await save(user);
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("a draft line whose category is gone still shows the amount", () => {
    render(
      <ExpenseWizard
        categories={CATEGORIES}
        draft={{
          id: ID,
          payee: "ร้านเดิม",
          vendorRef: null,
          expenseDate: daysAgo(1),
          backdatedReason: null,
          noEvidenceReason: null,
          lines: [{ categoryId: "missing", description: "", quantity: "2", unitPrice: "40.00" }],
          files: [],
        }}
      />,
    );
    expect(screen.getByText("ไม่พบหมวด")).toBeTruthy();
    expect((screen.getByLabelText("จำนวน") as HTMLInputElement).value).toBe("2");
    expect((screen.getByLabelText("ราคาต่อหน่วย (บาท)") as HTMLInputElement).value).toBe("40.00");
    expect(screen.getByText("80.00 บาท")).toBeTruthy();
  });
});
