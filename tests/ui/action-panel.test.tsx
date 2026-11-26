// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

import { ActionPanel } from "@/app/(app)/app/(guarded)/ActionPanel";
import type { ActionSpec } from "@/app/(app)/app/(guarded)/ActionPanel";

const REJECT: ActionSpec<"reject"> = {
  action: "reject",
  label: "ไม่อนุมัติ",
  question: "ไม่อนุมัติรายจ่าย",
  confirmLabel: "ยืนยันไม่อนุมัติ",
  done: "บันทึกการไม่อนุมัติแล้ว",
  reason: true,
  variant: "destructive",
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("ActionPanel", () => {
  it("keeps the dialog open with the typed reason when the action fails, and shows the error inside it", async () => {
    const run = vi.fn().mockResolvedValue({ ok: false, message: "คุณไม่ใช่ผู้ตรวจสอบของรายการนี้" });
    const user = userEvent.setup();
    render(<ActionPanel specs={[REJECT]} summary="ให้ ร้านสมชาย รวม 12,500.00 บาท" run={run} />);
    await user.click(screen.getByRole("button", { name: "ไม่อนุมัติ" }));
    const dialog = screen.getByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("เหตุผล"), "ยอดไม่ตรงใบเสร็จ");
    await user.click(within(dialog).getByRole("button", { name: "ยืนยันไม่อนุมัติ" }));

    await waitFor(() => expect(within(screen.getByRole("alertdialog")).getByRole("alert").textContent).toContain("ไม่ใช่ผู้ตรวจสอบ"));
    expect((within(screen.getByRole("alertdialog")).getByLabelText("เหตุผล") as HTMLInputElement).value).toBe("ยอดไม่ตรงใบเสร็จ");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the success banner on screen after the page refresh removes every button", async () => {
    const run = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    const props = { summary: "ให้ ร้านสมชาย รวม 12,500.00 บาท", run };
    const { rerender } = render(<ActionPanel {...props} specs={[REJECT]} />);
    await user.click(screen.getByRole("button", { name: "ไม่อนุมัติ" }));
    await user.type(screen.getByLabelText("เหตุผล"), "ยอดไม่ตรง");
    await user.click(screen.getByRole("button", { name: "ยืนยันไม่อนุมัติ" }));
    expect(await screen.findByText("บันทึกการไม่อนุมัติแล้ว")).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);

    rerender(<ActionPanel {...props} specs={[]} />);
    expect(screen.getByText("บันทึกการไม่อนุมัติแล้ว")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
