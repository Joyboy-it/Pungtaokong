// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateField } from "@/ui/DateField";

beforeEach(() => {
  // 10:00 เวลาไทย วันที่ 27 พ.ย. 2026
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T03:00:00.000Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness({ initial = "", error }: { initial?: string; error?: string }) {
  const [value, setValue] = useState(initial);
  return <DateField label="วันที่" value={value} onChange={setValue} error={error} />;
}

const input = () => screen.getByLabelText("วันที่") as HTMLInputElement;

describe("DateField", () => {
  it("is a date input with a label", () => {
    render(<Harness />);
    expect(input().type).toBe("date");
  });

  it("วันนี้ and เมื่อวาน fill the date (Thai calendar day)", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "วันนี้" }));
    expect(input().value).toBe("2026-11-27");
    await user.click(screen.getByRole("button", { name: "เมื่อวาน" }));
    expect(input().value).toBe("2026-11-26");
  });

  it("echoes the chosen date with a Buddhist year", () => {
    render(<Harness initial="2026-11-26" />);
    expect(screen.getByText("26 พ.ย. 2569")).toBeTruthy();
  });

  it("does not echo anything for an empty date and shows errors", () => {
    render(<Harness error="กรุณาเลือกวันที่" />);
    expect(screen.queryByText(/พ\.ศ\.|25\d\d/)).toBeNull();
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("กรุณาเลือกวันที่")).toBeTruthy();
  });
});
