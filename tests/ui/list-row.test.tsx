// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ListRow } from "@/ui/ListRow";

afterEach(cleanup);

describe("ListRow", () => {
  it("is a link with the title, subtitle, amount and badge", () => {
    render(
      <ListRow
        href="/app/expenses/abc"
        title="ร้านสมชาย"
        subtitle="26 พ.ย. 2569"
        amount="12,500.00"
        badge={<span>รอตรวจสอบ</span>}
      />,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/app/expenses/abc");
    expect(link.textContent).toContain("ร้านสมชาย");
    expect(link.textContent).toContain("26 พ.ย. 2569");
    expect(link.textContent).toContain("12,500.00");
    expect(link.textContent).toContain("บาท");
    expect(link.textContent).toContain("รอตรวจสอบ");
  });

  it("lists flags as text and works without optional parts", () => {
    render(<ListRow href="/x" title="ไม่มีส่วนเสริม" flags={["ย้อนหลัง", "ไม่มีหลักฐาน"]} />);
    expect(screen.getByText("ย้อนหลัง")).toBeTruthy();
    expect(screen.getByText("ไม่มีหลักฐาน")).toBeTruthy();
    expect(screen.queryByText("บาท")).toBeNull();
  });
});
