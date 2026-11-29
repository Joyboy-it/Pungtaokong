// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { Clock, List } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { StatusTabs } from "@/ui/StatusTabs";

afterEach(cleanup);

const TABS = [
  { label: "ทั้งหมด", icon: List, href: "/list", count: 5, active: true },
  { label: "รอตรวจสอบ", icon: Clock, href: "/list?status=pending_review", count: 2, active: false },
];

describe("StatusTabs", () => {
  it("shows each tab as a link with its word and count, and marks only the active one", () => {
    render(<StatusTabs label="กรองตามสถานะ" tabs={TABS} />);
    const nav = screen.getByRole("navigation", { name: "กรองตามสถานะ" });
    const all = within(nav).getByRole("link", { name: /ทั้งหมด/ });
    const review = within(nav).getByRole("link", { name: /รอตรวจสอบ/ });
    expect(all.getAttribute("href")).toBe("/list");
    expect(all.getAttribute("aria-current")).toBe("page");
    expect(all.textContent).toContain("5");
    expect(review.getAttribute("href")).toBe("/list?status=pending_review");
    expect(review.getAttribute("aria-current")).toBeNull();
    expect(review.textContent).toContain("2");
  });

  it("has no search when none is given", () => {
    render(<StatusTabs label="กรองตามสถานะ" tabs={TABS} />);
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("offers a plain GET search that keeps the other filters and the typed word", () => {
    const { container } = render(
      <StatusTabs
        label="กรองตามสถานะ"
        tabs={TABS}
        search={{ action: "/list", label: "ค้นหาชื่อหรือเลขที่", q: "สมชาย", hidden: { status: "posted" } }}
      />,
    );
    const form = screen.getByRole("search", { hidden: true });
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/list");
    expect((screen.getByLabelText("ค้นหาชื่อหรือเลขที่", { selector: "input" }) as HTMLInputElement).value).toBe("สมชาย");
    expect((container.querySelector('input[name="status"]') as HTMLInputElement).value).toBe("posted");
    expect(container.querySelector("details")?.hasAttribute("open")).toBe(true);
  });

  it("keeps the search closed until it is used", () => {
    const { container } = render(<StatusTabs label="กรองตามสถานะ" tabs={TABS} search={{ action: "/list", label: "ค้นหา", q: "" }} />);
    expect(container.querySelector("details")?.hasAttribute("open")).toBe(false);
  });
});
