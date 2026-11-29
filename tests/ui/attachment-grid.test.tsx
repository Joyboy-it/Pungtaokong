// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttachmentGrid } from "@/ui/AttachmentGrid";

afterEach(cleanup);

const FILES = [
  { id: "d1", fileName: "ใบเสร็จ.pdf", kind: "receipt", size: 2048 },
  { id: "d2", fileName: "สลิป.png", kind: "payment_proof", size: 3 * 1024 * 1024, removed: true },
];

describe("AttachmentGrid", () => {
  it("shows a small file or picture that opens when clicked", () => {
    render(<AttachmentGrid files={FILES} viewHref={(id) => `/files/${id}`} />);
    const links = screen.getAllByRole("link", { name: /ดู/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/files/d1", "/files/d2"]);
    expect(screen.getByText("ใบเสร็จ.pdf")).toBeTruthy();
    expect(screen.getByText("สลิป.png")).toBeTruthy();
    expect(screen.getByText("ไฟล์")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดู สลิป.png" }).querySelector("img")?.getAttribute("src")).toBe("/files/d2");
  });

  it("shows ถอดออก only with onRemove, and removed files read ถอดออกแล้ว without a remove button", async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<AttachmentGrid files={FILES} viewHref={(id) => `/files/${id}`} />);
    expect(screen.queryByRole("button", { name: /ถอดออก/ })).toBeNull();

    rerender(<AttachmentGrid files={FILES} viewHref={(id) => `/files/${id}`} onRemove={onRemove} />);
    const buttons = screen.getAllByRole("button", { name: /ถอดออก/ });
    expect(buttons).toHaveLength(1);
    expect(screen.getByText("ถอดออกแล้ว")).toBeTruthy();
    await user.click(buttons[0] as HTMLElement);
    expect(onRemove).toHaveBeenCalledWith("d1");
  });

  it("says so when there are no files", () => {
    render(<AttachmentGrid files={[]} viewHref={(id) => id} />);
    expect(screen.getByText("ยังไม่มีไฟล์แนบ")).toBeTruthy();
  });
});
