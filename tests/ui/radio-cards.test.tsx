// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RadioCards } from "@/ui/RadioCards";

afterEach(cleanup);

const OPTIONS = [
  { value: "cash", label: "เงินสด", hint: "จ่ายเป็นเงินสดทันที" },
  { value: "transfer", label: "โอนเงิน" },
  { value: "promptpay", label: "พร้อมเพย์" },
] as const;

describe("RadioCards", () => {
  it("has a legend, marks the checked option and shows hints", () => {
    render(<RadioCards name="method" legend="จ่ายด้วยวิธีใด" value="transfer" options={[...OPTIONS]} onChange={() => {}} />);
    const group = screen.getByRole("group", { name: "จ่ายด้วยวิธีใด" });
    expect(group.tagName).toBe("FIELDSET");
    expect((screen.getByRole("radio", { name: /โอนเงิน/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: /เงินสด/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("จ่ายเป็นเงินสดทันที")).toBeTruthy();
  });

  it("reports the chosen value", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<RadioCards name="method" legend="จ่ายด้วยวิธีใด" value={null} options={[...OPTIONS]} onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: /พร้อมเพย์/ }));
    expect(onChange).toHaveBeenCalledWith("promptpay");
  });

  it("links the error text to the group", () => {
    render(<RadioCards name="method" legend="จ่ายด้วยวิธีใด" value={null} options={[...OPTIONS]} onChange={() => {}} error="กรุณาเลือกวิธีจ่าย" />);
    expect(screen.getByText("กรุณาเลือกวิธีจ่าย")).toBeTruthy();
    const group = screen.getByRole("group", { name: "จ่ายด้วยวิธีใด" });
    expect(group.getAttribute("aria-describedby")).toBe(screen.getByText("กรุณาเลือกวิธีจ่าย").id);
  });
});
