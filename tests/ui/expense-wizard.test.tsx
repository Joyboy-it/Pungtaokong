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
const PURPOSES = [{ id: "p1", name: "ทุนการศึกษา" }];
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

const next = (user: User) => user.click(screen.getByRole("button", { name: "ถัดไป" }));

async function basics(user: User, o: { payee?: string; vendorRef?: string } = {}) {
  await user.type(screen.getByLabelText("ผู้รับเงิน"), o.payee ?? "ร้านสมชาย");
  if (o.vendorRef) await user.type(screen.getByLabelText("เลขที่ใบเสร็จ (ไม่บังคับ)"), o.vendorRef);
  await user.click(screen.getByRole("button", { name: "วันนี้" }));
  await next(user);
  await screen.findByText("ขั้นที่ 2 จาก 5");
}

async function lines(user: User, amount = "1500") {
  await user.selectOptions(screen.getByLabelText("หมวดรายจ่าย"), "c1");
  await user.type(screen.getByLabelText("ยอดเงิน (บาท)"), amount);
  await next(user);
  await screen.findByText("ขั้นที่ 3 จาก 5");
}

async function purpose(user: User) {
  await user.click(screen.getByRole("radio", { name: /ทุนการศึกษา/ }));
  await next(user);
  await screen.findByText("ขั้นที่ 4 จาก 5");
}

async function withFile(user: User) {
  const file = new File(["%PDF-1.4"], "ใบเสร็จ.pdf", { type: "application/pdf" });
  await user.upload(screen.getByLabelText("เลือกไฟล์"), file);
  await screen.findByText("ใบเสร็จ.pdf");
}

async function toReview(user: User, o: { vendorRef?: string } = {}) {
  await basics(user, o);
  await lines(user);
  await purpose(user);
  await withFile(user);
  await next(user);
  await screen.findByText("ขั้นที่ 5 จาก 5");
}

function renderWizard() {
  return render(<ExpenseWizard categories={CATEGORIES} purposes={PURPOSES} />);
}

describe("step 1", () => {
  it("shows the backdated reason field only when the date is more than 7 days old", async () => {
    const user = userEvent.setup();
    renderWizard();
    const date = screen.getByLabelText("วันที่ของรายจ่าย");
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
    await user.type(date, daysAgo(7));
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
    await user.clear(date);
    await user.type(date, daysAgo(8));
    expect(screen.getByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "วันนี้" }));
    expect(screen.queryByLabelText("เหตุผลที่บันทึกย้อนหลัง")).toBeNull();
  });

  it("วันนี้ and เมื่อวาน fill the date", async () => {
    const user = userEvent.setup();
    renderWizard();
    const date = screen.getByLabelText("วันที่ของรายจ่าย") as HTMLInputElement;
    await user.click(screen.getByRole("button", { name: "วันนี้" }));
    expect(date.value).toBe(daysAgo(0));
    await user.click(screen.getByRole("button", { name: "เมื่อวาน" }));
    expect(date.value).toBe(daysAgo(1));
  });

  it("requires payee, date and (when old) the reason, focusing the first invalid field without calling the server", async () => {
    const user = userEvent.setup();
    renderWizard();
    await next(user);
    expect(screen.getByText("กรุณากรอกชื่อผู้รับเงิน")).toBeTruthy();
    expect(screen.getByText("กรุณาเลือกวันที่ของรายจ่าย")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ผู้รับเงิน")));
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("ผู้รับเงิน"), "ร้าน");
    await user.type(screen.getByLabelText("วันที่ของรายจ่าย"), daysAgo(20));
    await next(user);
    expect(screen.getByText("กรุณาบอกเหตุผลที่บันทึกย้อนหลัง")).toBeTruthy();
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();
  });

  it("creates the draft once and saves the step, showing บันทึกร่างแล้ว", async () => {
    const user = userEvent.setup();
    renderWizard();
    expect(screen.queryByText("บันทึกร่างแล้ว")).toBeNull();
    await basics(user, { vendorRef: "INV-1" });
    expect(mocks.createExpenseDraftAction).toHaveBeenCalledTimes(1);
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledWith({
      id: ID,
      patch: { payee: "ร้านสมชาย", vendorRef: "INV-1", expenseDate: daysAgo(0), backdatedReason: null },
    });
    expect(screen.getByText("บันทึกร่างแล้ว")).toBeTruthy();
  });

  it("keeps the user on step 1 with a persistent message when saving fails", async () => {
    const user = userEvent.setup();
    mocks.saveExpenseDraftAction.mockResolvedValueOnce({ ok: false, message: "วันที่ต้องไม่เป็นวันในอนาคต" });
    renderWizard();
    await user.type(screen.getByLabelText("ผู้รับเงิน"), "ร้าน");
    await user.click(screen.getByRole("button", { name: "วันนี้" }));
    await next(user);
    expect((await screen.findByRole("alert")).textContent).toContain("วันที่ต้องไม่เป็นวันในอนาคต");
    expect(screen.getByText("ขั้นที่ 1 จาก 5")).toBeTruthy();
    expect(screen.queryByText("บันทึกร่างแล้ว")).toBeNull();
  });
});

describe("step 2", () => {
  it("adds and removes lines and shows the running total", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    expect(screen.queryByRole("button", { name: /ลบบรรทัด/ })).toBeNull();
    await user.type(screen.getByLabelText("ยอดเงิน (บาท)"), "1000");
    await user.click(screen.getByRole("button", { name: "เพิ่มรายการ" }));
    const amounts = screen.getAllByLabelText("ยอดเงิน (บาท)");
    expect(amounts).toHaveLength(2);
    await user.type(amounts[1] as HTMLElement, "250.50");
    expect(screen.getByText("รวม 1,250.50 บาท")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "ลบบรรทัดที่ 2" }));
    expect(screen.getAllByLabelText("ยอดเงิน (บาท)")).toHaveLength(1);
    expect(screen.getByText("รวม 1,000.00 บาท")).toBeTruthy();
  });

  it("a line with an empty category shows an error under the field and focuses it", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await user.type(screen.getByLabelText("ยอดเงิน (บาท)"), "100");
    await next(user);
    expect(screen.getByText("กรุณาเลือกหมวดรายจ่าย", { selector: "p" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("หมวดรายจ่าย")));
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledTimes(1);
  });

  it("rejects a missing or malformed amount", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await user.selectOptions(screen.getByLabelText("หมวดรายจ่าย"), "c1");
    await next(user);
    expect(screen.getByText("กรุณากรอกยอดเงิน")).toBeTruthy();
    await user.type(screen.getByLabelText("ยอดเงิน (บาท)"), "12ab");
    await next(user);
    expect(screen.getByText(/ยอดเงินไม่ถูกต้อง/)).toBeTruthy();
    await user.clear(screen.getByLabelText("ยอดเงิน (บาท)"));
    await user.type(screen.getByLabelText("ยอดเงิน (บาท)"), "0");
    await next(user);
    expect(screen.getByText("ยอดเงินต้องมากกว่า 0")).toBeTruthy();
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledTimes(1);
  });

  it("sends each amount in the database format", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user, "1,500.5");
    expect(mocks.saveExpenseDraftAction).toHaveBeenLastCalledWith({
      id: ID,
      patch: { lines: [{ categoryId: "c1", description: "", amount: "1500.50" }] },
    });
  });
});

describe("step 3 and 4", () => {
  it("step 3 requires choosing a purpose and focuses the first option", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user);
    await next(user);
    expect(screen.getByText("กรุณาเลือกวัตถุประสงค์ของเงิน")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("radio")[0]));
    await user.click(screen.getByRole("radio", { name: /เงินทั่วไป/ }));
    await next(user);
    await screen.findByText("ขั้นที่ 4 จาก 5");
    expect(mocks.saveExpenseDraftAction).toHaveBeenLastCalledWith({ id: ID, patch: { purposeId: null } });
  });

  it("step 4 uploads a file, shows ดู and ถอดออก, and removing needs a reason", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user);
    await purpose(user);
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

  it("step 4 offers both capture and pick buttons with the right file hints", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user);
    await purpose(user);
    const camera = screen.getByLabelText("ถ่ายรูปใบเสร็จ") as HTMLInputElement;
    expect(camera.accept).toBe("image/*");
    expect(camera.getAttribute("capture")).toBe("environment");
    expect((screen.getByLabelText("เลือกไฟล์") as HTMLInputElement).accept).toBe("image/jpeg,image/png,application/pdf");
  });

  it("step 4 shows the server's message for a refused upload and keeps no file", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ ok: false, message: "รับเฉพาะไฟล์ JPEG, PNG และ PDF กรุณาเลือกไฟล์ใหม่" }) });
    renderWizard();
    await basics(user);
    await lines(user);
    await purpose(user);
    await user.upload(screen.getByLabelText("เลือกไฟล์"), new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect((await screen.findByRole("alert")).textContent).toContain("รับเฉพาะไฟล์ JPEG");
    expect(screen.getByText("ยังไม่มีไฟล์แนบ")).toBeTruthy();
  });

  it("step 4 needs a file, or ไม่มีหลักฐาน with a reason", async () => {
    const user = userEvent.setup();
    renderWizard();
    await basics(user);
    await lines(user);
    await purpose(user);
    await next(user);
    expect(screen.getByRole("alert").textContent).toContain("กรุณาแนบหลักฐาน");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("ไม่มีหลักฐาน")));

    await user.click(screen.getByLabelText("ไม่มีหลักฐาน"));
    await next(user);
    expect(screen.getByText("กรุณาบอกเหตุผลที่ไม่มีหลักฐาน")).toBeTruthy();
    expect(mocks.previewExpenseAction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("เหตุผลที่ไม่มีหลักฐาน"), "ร้านไม่ออกใบเสร็จ");
    await next(user);
    await screen.findByText("ขั้นที่ 5 จาก 5");
    expect(mocks.saveExpenseDraftAction).toHaveBeenCalledWith({ id: ID, patch: { noEvidenceReason: "ร้านไม่ออกใบเสร็จ" } });
  });
});

describe("step 5", () => {
  it("summarizes every section with an edit button for each", async () => {
    const user = userEvent.setup();
    renderWizard();
    await toReview(user);
    expect(screen.getByRole("heading", { name: "ตรวจสอบก่อนยืนยัน" })).toBeTruthy();
    expect(screen.getByText("ร้านสมชาย")).toBeTruthy();
    expect(screen.getByText("ค่าวัสดุ")).toBeTruthy();
    expect(screen.getByText("รวม 1,500.00 บาท")).toBeTruthy();
    expect(screen.getByText("ทุนการศึกษา")).toBeTruthy();
    expect(screen.getByText("แนบไฟล์ 1 ไฟล์")).toBeTruthy();
    for (const title of ["ผู้รับเงินและวันที่", "รายการและยอดเงิน", "วัตถุประสงค์ของเงิน", "หลักฐาน"]) {
      expect(screen.getByRole("button", { name: `แก้ไข${title}` })).toBeTruthy();
    }
    await user.click(screen.getByRole("button", { name: "แก้ไขรายการและยอดเงิน" }));
    expect(screen.getByText("ขั้นที่ 2 จาก 5")).toBeTruthy();
    expect((screen.getByLabelText("ยอดเงิน (บาท)") as HTMLInputElement).value).toBe("1,500.00");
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
    await toReview(user, { vendorRef: "INV-1" });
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
    await toReview(user);
    expect(screen.getByRole("alert").textContent).toContain("ยังกรอกไม่ครบ: รายการ");
    expect((screen.getByRole("button", { name: "ส่งตรวจสอบ" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the confirm dialog states the payee and total and does not submit until confirmed", async () => {
    const user = userEvent.setup();
    renderWizard();
    await toReview(user);
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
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
    await toReview(user);
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    await user.dblClick(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    expect(mocks.submitExpenseAction).toHaveBeenCalledTimes(1);
    release({ ok: true });
    await screen.findByRole("heading", { name: "ส่งตรวจสอบเรียบร้อยแล้ว" });
    expect(screen.getByRole("status").textContent).toContain("ร้านสมชาย");
    expect(screen.getByRole("link", { name: "ไปที่รายการรายจ่าย" }).getAttribute("href")).toBe("/app/expenses");
  });

  it("shows the server's refusal as a persistent message and stays on the review step", async () => {
    const user = userEvent.setup();
    mocks.submitExpenseAction.mockResolvedValue({ ok: false, message: "ยังไม่ได้ตั้งวงเงินอนุมัติ กรุณาแจ้งผู้ดูแลระบบ" });
    renderWizard();
    await toReview(user);
    await user.click(screen.getByRole("button", { name: "ส่งตรวจสอบ" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "ยืนยันส่งตรวจสอบ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ยังไม่ได้ตั้งวงเงินอนุมัติ");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("ขั้นที่ 5 จาก 5")).toBeTruthy();
  });
});

describe("resuming a draft", () => {
  it("fills the fields from the draft, keeps the existing id and does not create another draft", async () => {
    const user = userEvent.setup();
    render(
      <ExpenseWizard
        categories={CATEGORIES}
        purposes={PURPOSES}
        draft={{
          id: ID,
          payee: "ร้านเดิม",
          vendorRef: "R-9",
          expenseDate: daysAgo(2),
          backdatedReason: null,
          purposeId: null,
          noEvidenceReason: null,
          lines: [{ categoryId: "c2", description: "ค่ารถ", amount: "2500.00" }],
          files: [{ id: "d7", fileName: "slip.pdf", kind: "receipt", size: 2048 }],
        }}
      />,
    );
    expect((screen.getByLabelText("ผู้รับเงิน") as HTMLInputElement).value).toBe("ร้านเดิม");
    expect((screen.getByLabelText("วันที่ของรายจ่าย") as HTMLInputElement).value).toBe(daysAgo(2));
    await next(user);
    await screen.findByText("ขั้นที่ 2 จาก 5");
    expect(mocks.createExpenseDraftAction).not.toHaveBeenCalled();
    expect((screen.getByLabelText("หมวดรายจ่าย") as HTMLSelectElement).value).toBe("c2");
    expect((screen.getByLabelText("ยอดเงิน (บาท)") as HTMLInputElement).value).toBe("2,500.00");
  });
});
