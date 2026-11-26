// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Status } from "@/modules/approval";
import { StatusBadge } from "@/ui/StatusBadge";

afterEach(cleanup);

const WORDS: Record<Status, string> = {
  draft: "ร่าง",
  pending_review: "รอตรวจสอบ",
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  posted: "จ่ายแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิกแล้ว",
};

describe("StatusBadge", () => {
  it("shows the Thai word and an icon for every status", () => {
    for (const [status, word] of Object.entries(WORDS) as [Status, string][]) {
      const { container, unmount } = render(<StatusBadge status={status} />);
      expect(screen.getByText(word)).toBeTruthy();
      expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      unmount();
    }
  });

  it('draft with round 2 reads "ส่งกลับแก้ไข"', () => {
    render(<StatusBadge status="draft" round={2} />);
    expect(screen.getByText("ส่งกลับแก้ไข")).toBeTruthy();
    expect(screen.queryByText("ร่าง")).toBeNull();
  });

  it("round only changes the draft wording", () => {
    render(<StatusBadge status="pending_review" round={3} />);
    expect(screen.getByText("รอตรวจสอบ")).toBeTruthy();
  });
});
