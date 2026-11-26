// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/ui/ConfirmDialog";

afterEach(cleanup);

function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <div>
      <button type="button">ปุ่มนอกกล่อง</button>
      <ConfirmDialog open title="บันทึกบทบาทของสมชาย" confirmLabel="ยืนยันการบันทึก" onConfirm={onConfirm} onCancel={onCancel} {...props} />
    </div>,
  );
  return { onConfirm, onCancel, ...view };
}

describe("ConfirmDialog", () => {
  it("renders nothing while closed", () => {
    setup({ open: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not close when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    const { onCancel, onConfirm } = setup();
    const backdrop = screen.getByRole("alertdialog").parentElement as HTMLElement;
    await user.click(backdrop);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("confirm stays disabled until a reason is typed when a reason is required", async () => {
    const user = userEvent.setup();
    const { onConfirm } = setup({ requireReason: true });
    const confirm = screen.getByRole("button", { name: "ยืนยันการบันทึก" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    await user.type(screen.getByLabelText("เหตุผล"), "   ");
    expect(confirm.disabled).toBe(true);

    await user.type(screen.getByLabelText("เหตุผล"), "เริ่มงานใหม่");
    expect(confirm.disabled).toBe(false);
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith("เริ่มงานใหม่");
  });

  it("the buttons share one sizing class and the cancel label defaults to กลับไปแก้ไข", () => {
    setup();
    const cancel = screen.getByRole("button", { name: "กลับไปแก้ไข" });
    const confirm = screen.getByRole("button", { name: "ยืนยันการบันทึก" });
    const shared = (cancel.className.split(" ") as string[]).filter((c) => c.includes("action") && confirm.className.includes(c));
    expect(shared.length).toBeGreaterThan(0);
  });

  it("uses the full action as its accessible name and moves focus inside", () => {
    setup({ requireReason: true });
    const dialog = screen.getByRole("alertdialog", { name: "บันทึกบทบาทของสมชาย" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("keeps Tab focus inside the dialog", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = screen.getByRole("alertdialog");
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Escape and the cancel button both cancel, but not while pending", async () => {
    const user = userEvent.setup();
    const { onCancel, rerender } = setup();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "กลับไปแก้ไข" }));
    expect(onCancel).toHaveBeenCalledTimes(2);

    rerender(
      <div>
        <ConfirmDialog open pending title="x" confirmLabel="ยืนยัน" onConfirm={vi.fn()} onCancel={onCancel} />
      </div>,
    );
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("forgets the typed reason after it is closed and opened again", async () => {
    const user = userEvent.setup();
    const props = { title: "x", confirmLabel: "ยืนยัน", requireReason: true, onConfirm: vi.fn(), onCancel: vi.fn() };
    const { rerender } = render(<ConfirmDialog open {...props} />);
    await user.type(screen.getByLabelText("เหตุผล"), "เหตุผลเดิม");
    rerender(<ConfirmDialog open={false} {...props} />);
    rerender(<ConfirmDialog open {...props} />);
    expect((screen.getByLabelText("เหตุผล") as HTMLInputElement).value).toBe("");
  });
});
