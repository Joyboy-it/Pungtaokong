// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StepProgress } from "@/ui/StepProgress";

afterEach(cleanup);

describe("StepProgress", () => {
  it('renders "ขั้นที่ 2 จาก 5" as text', () => {
    render(<StepProgress current={2} total={5} />);
    expect(screen.getByText("ขั้นที่ 2 จาก 5")).toBeTruthy();
  });

  it("shows the label of the current step when labels are given", () => {
    render(<StepProgress current={2} total={3} labels={["ผู้รับเงิน", "รายการ", "ตรวจสอบก่อนยืนยัน"]} />);
    expect(screen.getByText("ขั้นที่ 2 จาก 3")).toBeTruthy();
    expect(screen.getByText("รายการ")).toBeTruthy();
    expect(screen.queryByText("ผู้รับเงิน")).toBeNull();
  });
});
