// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectField } from "@/ui/SelectField";

afterEach(cleanup);

const OPTIONS = [
  { value: "asset", label: "สินทรัพย์" },
  { value: "expense", label: "ค่าใช้จ่าย" },
];

describe("SelectField", () => {
  it("has a visible label tied to the select and lists every option", () => {
    render(<SelectField label="ประเภทบัญชี" options={OPTIONS} defaultValue="expense" />);
    const select = screen.getByLabelText("ประเภทบัญชี") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.value).toBe("expense");
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["สินทรัพย์", "ค่าใช้จ่าย"]);
  });

  it("links helper and error text with aria-describedby and marks the select invalid", () => {
    render(<SelectField label="ประเภทบัญชี" options={OPTIONS} helper="เลือกให้ตรงกับชนิดหมวด" error="กรุณาเลือกประเภท" />);
    const select = screen.getByLabelText("ประเภทบัญชี");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    const described = (select.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["กรุณาเลือกประเภท", "เลือกให้ตรงกับชนิดหมวด"]);
  });

  it("reports changes", async () => {
    const onChange = vi.fn();
    render(<SelectField label="ประเภทบัญชี" options={OPTIONS} onChange={onChange} />);
    await userEvent.setup().selectOptions(screen.getByLabelText("ประเภทบัญชี"), "expense");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
