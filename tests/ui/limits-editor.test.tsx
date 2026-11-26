// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  currentApprovalLimits: vi.fn(),
  saveLimitsAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", () => ({ withTransaction: (fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/modules/identity/server", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/modules/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/settings")>()),
  settings: { currentApprovalLimits: mocks.currentApprovalLimits },
}));
vi.mock("@/app/(app)/app/(guarded)/settings/limits/actions", () => ({ saveLimitsAction: mocks.saveLimitsAction }));

import LimitsPage from "@/app/(app)/app/(guarded)/settings/limits/page";
import { LimitsEditor } from "@/app/(app)/app/(guarded)/settings/limits/LimitsEditor";

const CURRENT = {
  versionId: "v1",
  version: 3,
  createdAt: new Date("2026-11-20T03:00:00Z"),
  reason: "ตามมติที่ประชุม",
  rows: [
    { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
    { minAmount: "5000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveLimitsAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

const range = (n: number) => screen.getByRole("group", { name: `ช่วงที่ ${n}` });

describe("limits page", () => {
  it("is closed to a finance_admin without reading the limits", async () => {
    mocks.requireActor.mockResolvedValue({ id: "f", roles: ["finance_admin"] });
    render(await LimitsPage());
    expect(screen.getByRole("alert").textContent).toContain("ไม่มีสิทธิ์จัดการวงเงินอนุมัติ");
    expect(mocks.currentApprovalLimits).not.toHaveBeenCalled();
  });

  it("shows the current version, its date and reason, and loads the editor with its rows", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.currentApprovalLimits.mockResolvedValue(CURRENT);
    render(await LimitsPage());
    expect(screen.getByText(/เวอร์ชัน 3/).textContent).toContain("20 พ.ย. 2569");
    expect(screen.getByText(/ตามมติที่ประชุม/)).toBeTruthy();
    expect((within(range(1)).getByLabelText("ถึง (บาท)") as HTMLInputElement).value).toBe("5,000.00");
    expect((within(range(2)).getByLabelText("จำนวนผู้อนุมัติที่ต้องมี") as HTMLInputElement).value).toBe("2");
  });

  it("says no limits have been set yet and starts with one open range", async () => {
    mocks.requireActor.mockResolvedValue({ id: "a", roles: ["system_admin"] });
    mocks.currentApprovalLimits.mockResolvedValue(null);
    render(await LimitsPage());
    expect(screen.getByText(/ยังไม่เคยตั้งวงเงินอนุมัติ/)).toBeTruthy();
    expect(within(range(1)).getByText(/ไม่จำกัด/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "ช่วงที่ 2" })).toBeNull();
  });
});

describe("LimitsEditor", () => {
  const editor = (rows = CURRENT.rows) => (
    <LimitsEditor initialRows={rows} />
  );

  it("adding a range makes the new lower bound follow the typed upper bound", async () => {
    const user = userEvent.setup();
    render(<LimitsEditor initialRows={[]} />);
    await user.click(screen.getByRole("button", { name: "เพิ่มช่วง" }));
    expect(within(range(2)).getByText(/ตั้งแต่ —/)).toBeTruthy();
    await user.type(within(range(1)).getByLabelText("ถึง (บาท)"), "50000");
    expect(within(range(2)).getByText(/ตั้งแต่ 50,000.01 บาท/)).toBeTruthy();
    expect(within(range(1)).getByText(/ตั้งแต่ 0.00 บาท/)).toBeTruthy();
    expect(within(range(2)).getByText(/ไม่จำกัด/)).toBeTruthy();
  });

  it("formats an amount with thousands separators when the field loses focus", async () => {
    const user = userEvent.setup();
    render(editor());
    const field = within(range(1)).getByLabelText("ถึง (บาท)") as HTMLInputElement;
    await user.clear(field);
    await user.type(field, "12500.5");
    await user.tab();
    expect(field.value).toBe("12,500.50");
    expect(range(2).textContent).toContain("12,500.51");
  });

  it("leaves a badly grouped amount as typed instead of rewriting it on blur", async () => {
    const user = userEvent.setup();
    render(editor());
    const field = within(range(1)).getByLabelText("ถึง (บาท)") as HTMLInputElement;
    await user.clear(field);
    await user.type(field, "1,5");
    await user.tab();
    expect(field.value).toBe("1,5");
  });

  it("removing a range is possible except for the last remaining one", async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(within(range(2)).getByRole("button", { name: "ลบช่วงที่ 2" }));
    expect(screen.queryByRole("group", { name: "ช่วงที่ 2" })).toBeNull();
    expect(screen.queryByRole("button", { name: /ลบช่วงที่/ })).toBeNull();
  });

  it("an invalid table shows the error under the field, focuses it and opens no dialog", async () => {
    const user = userEvent.setup();
    render(editor());
    const field = within(range(1)).getByLabelText("ถึง (บาท)");
    await user.clear(field);
    await user.type(field, "abc");
    await user.click(screen.getByRole("button", { name: "บันทึกวงเงินใหม่" }));

    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(within(range(1)).getByText(/ทศนิยมไม่เกิน 2 ตำแหน่ง/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.saveLimitsAction).not.toHaveBeenCalled();
  });

  it("an upper bound below the previous one is refused", async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(screen.getByRole("button", { name: "เพิ่มช่วง" }));
    const second = within(range(2)).getByLabelText("ถึง (บาท)");
    await user.type(second, "4000");
    await user.click(screen.getByRole("button", { name: "บันทึกวงเงินใหม่" }));
    expect(second.getAttribute("aria-invalid")).toBe("true");
    expect(within(range(2)).getByText(/ต้องมากกว่า 5,000.00 บาท/)).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("a valid table opens a confirm dialog that lists every range and needs a reason, then saves", async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(screen.getByRole("button", { name: "บันทึกวงเงินใหม่" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("0.00 – 5,000.00 บาท");
    expect(dialog.textContent).toContain("5,000.01 บาทขึ้นไป");
    expect(dialog.textContent).toContain("ระดับ 2 ขึ้นไป");
    expect(dialog.textContent).toContain("2 คน");
    expect(dialog.textContent).toContain("ใช้กับรายการที่สร้างหลังจากนี้เท่านั้น");

    const confirm = within(dialog).getByRole("button", { name: "ยืนยันการบันทึก" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ปรับตามมติ");
    await user.click(confirm);

    await waitFor(() => expect(mocks.saveLimitsAction).toHaveBeenCalledTimes(1));
    expect(mocks.saveLimitsAction).toHaveBeenCalledWith({
      rows: [
        { maxAmount: "5,000.00", minTier: "0", requiredApprovals: "1" },
        { maxAmount: "", minTier: "2", requiredApprovals: "2" },
      ],
      reason: "ปรับตามมติ",
    });
    expect((await screen.findByRole("status")).textContent).toContain("บันทึกวงเงินอนุมัติใหม่แล้ว");
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("shows the action's message, closes the dialog and keeps the edits when saving is refused", async () => {
    const user = userEvent.setup();
    mocks.saveLimitsAction.mockResolvedValueOnce({ ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" });
    render(editor());
    const tier = within(range(1)).getByLabelText("ระดับผู้อนุมัติขั้นต่ำ") as HTMLInputElement;
    await user.clear(tier);
    await user.type(tier, "1");
    await user.click(screen.getByRole("button", { name: "บันทึกวงเงินใหม่" }));
    await user.type(screen.getByLabelText("เหตุผล"), "x");
    await user.click(screen.getByRole("button", { name: "ยืนยันการบันทึก" }));

    expect((await screen.findByRole("alert")).textContent).toContain("คุณไม่มีสิทธิ์ทำรายการนี้");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(tier.value).toBe("1");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
