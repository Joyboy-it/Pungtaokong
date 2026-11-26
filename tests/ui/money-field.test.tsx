// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { formatMoneyInput, parseMoneyInput } from "@/ui/money-input";
import { MoneyField } from "@/ui/MoneyField";

afterEach(cleanup);

function Harness({ initial = "", error }: { initial?: string; error?: string }) {
  const [value, setValue] = useState(initial);
  return <MoneyField label="ยอดเงิน" value={value} onChange={setValue} error={error} helper="ตัวเลขเท่านั้น เช่น 1,500.00" />;
}

const field = () => screen.getByLabelText("ยอดเงิน") as HTMLInputElement;

describe("money input conversion", () => {
  it("parses plain and correctly grouped amounts only", () => {
    expect(parseMoneyInput("12500.5")?.toFixed(2)).toBe("12500.50");
    expect(parseMoneyInput(" 1,250.75 ")?.toFixed(2)).toBe("1250.75");
    for (const bad of ["1,5", "1,00", "12,34,567", "1e3", "-5", "12.345", "abc", "", "1,000,"]) {
      expect(parseMoneyInput(bad)).toBeNull();
    }
  });

  it("formats valid text and leaves the rest as typed", () => {
    expect(formatMoneyInput("12500.5")).toBe("12,500.50");
    expect(formatMoneyInput("0")).toBe("0.00");
    expect(formatMoneyInput("1,5")).toBe("1,5");
    expect(formatMoneyInput("abc")).toBe("abc");
  });
});

describe("MoneyField", () => {
  it("is a decimal text input with a label and helper", () => {
    render(<Harness />);
    expect(field().getAttribute("inputmode")).toBe("decimal");
    expect(screen.getByText("ตัวเลขเท่านั้น เช่น 1,500.00")).toBeTruthy();
  });

  it('formats "12500.5" to "12,500.50" on blur', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "12500.5");
    expect(field().value).toBe("12500.5");
    await user.tab();
    expect(field().value).toBe("12,500.50");
  });

  it('leaves "1,5" as typed so it is never silently turned into 15.00', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "1,5");
    await user.tab();
    expect(field().value).toBe("1,5");
  });

  it("accepts paste", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(field());
    await user.paste("1,250.75");
    expect(field().value).toBe("1,250.75");
    await user.tab();
    expect(field().value).toBe("1,250.75");
  });

  it("marks the field invalid when given an error", () => {
    render(<Harness error="กรอกยอดเป็นตัวเลข" />);
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("กรอกยอดเป็นตัวเลข")).toBeTruthy();
  });
});
