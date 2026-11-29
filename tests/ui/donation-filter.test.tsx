// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DonationFilter } from "@/app/(app)/app/(guarded)/auction/donations/DonationFilter";

afterEach(cleanup);

describe("DonationFilter", () => {
  it("opens a search dialog with the date range, donor and method, and keeps the status tab", () => {
    const { container } = render(
      <DonationFilter
        status="posted"
        from="2026-11-01"
        to=""
        donor=""
        method="cash"
        donors={[{ id: "none", name: "ไม่ระบุชื่อ" }]}
        clearHref="/app/auction/donations?status=posted"
      />,
    );
    const form = container.querySelector("form");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/app/auction/donations");
    expect((container.querySelector('input[name="status"]') as HTMLInputElement).value).toBe("posted");
    expect(screen.getByRole("button", { name: "ค้นหา" })).toBeTruthy();
    expect(container.querySelector('input[name="from"]')).toBeTruthy();
    expect(container.querySelector('input[name="to"]')).toBeTruthy();
    expect(container.querySelector('select[name="donor"]')).toBeTruthy();
    expect(container.querySelector('select[name="method"]')).toBeTruthy();
    expect(container.querySelector('select[name="purpose"]')).toBeNull();
    expect(container.querySelector('a[href="/app/auction/donations?status=posted"]')?.textContent).toContain("ล้างตัวกรอง");
  });
});
