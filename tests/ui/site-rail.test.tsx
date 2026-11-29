// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rail } from "@/app/(public)/(site)/_components/Rail";

const scrollBy = vi.fn();

function layout(el: HTMLElement, o: { client: number; total: number; pos: number; vertical?: boolean }) {
  const [clientKey, totalKey, posKey] = o.vertical
    ? (["clientHeight", "scrollHeight", "scrollTop"] as const)
    : (["clientWidth", "scrollWidth", "scrollLeft"] as const);
  Object.defineProperty(el, clientKey, { configurable: true, value: o.client });
  Object.defineProperty(el, totalKey, { configurable: true, value: o.total });
  Object.defineProperty(el, posKey, { configurable: true, writable: true, value: o.pos });
}

function items(count: number) {
  return Array.from({ length: count }, (_, i) => <li key={i}>รายการ {i + 1}</li>);
}

beforeEach(() => {
  scrollBy.mockReset();
  Element.prototype.scrollBy = scrollBy as unknown as typeof Element.prototype.scrollBy;
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe("Rail", () => {
  it("is a keyboard-focusable named region around a real list", () => {
    render(<Rail label="โครงการเด่น">{items(3)}</Rail>);
    const region = screen.getByRole("region", { name: "รายการโครงการเด่น" });
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(within(region).getAllByRole("listitem").length).toBe(3);
  });

  it("has labelled previous/next buttons, with previous disabled at the start", () => {
    render(<Rail label="ข่าว">{items(10)}</Rail>);
    const region = screen.getByRole("region", { name: "รายการข่าว" });
    act(() => {
      layout(region, { client: 300, total: 1000, pos: 0 });
      fireEvent.scroll(region);
    });
    expect((screen.getByRole("button", { name: "ก่อนหน้า" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "ถัดไป" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("scrolls by most of a screen when a button is pressed", async () => {
    render(<Rail label="ข่าว">{items(10)}</Rail>);
    const region = screen.getByRole("region", { name: "รายการข่าว" });
    act(() => {
      layout(region, { client: 300, total: 1000, pos: 0 });
      fireEvent.scroll(region);
    });
    await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 270, behavior: "smooth" });
  });

  it("disables the next button at the end and enables the previous one", () => {
    render(<Rail label="ข่าว">{items(10)}</Rail>);
    const region = screen.getByRole("region", { name: "รายการข่าว" });
    act(() => {
      layout(region, { client: 300, total: 1000, pos: 700 });
      fireEvent.scroll(region);
    });
    expect((screen.getByRole("button", { name: "ถัดไป" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "ก่อนหน้า" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("jumps without animation for people who prefer reduced motion", async () => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    render(<Rail label="ข่าว">{items(10)}</Rail>);
    const region = screen.getByRole("region", { name: "รายการข่าว" });
    act(() => {
      layout(region, { client: 300, total: 1000, pos: 0 });
      fireEvent.scroll(region);
    });
    await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 270, behavior: "auto" });
  });

  it("uses up/down wording and vertical scrolling for the board", async () => {
    render(
      <Rail label="บอร์ดประกาศ" orientation="vertical">
        {items(10)}
      </Rail>,
    );
    const region = screen.getByRole("region", { name: "รายการบอร์ดประกาศ" });
    act(() => {
      layout(region, { client: 400, total: 2000, pos: 0, vertical: true });
      fireEvent.scroll(region);
    });
    expect(screen.queryByRole("button", { name: "ถัดไป" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "เลื่อนลง" }));
    expect(scrollBy).toHaveBeenCalledWith({ top: 360, behavior: "smooth" });
    expect((screen.getByRole("button", { name: "เลื่อนขึ้น" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("never scrolls on its own", () => {
    vi.useFakeTimers();
    try {
      render(<Rail label="ข่าว">{items(10)}</Rail>);
      vi.advanceTimersByTime(60_000);
      expect(scrollBy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

function within(el: HTMLElement) {
  return {
    getAllByRole: (role: string) => Array.from(el.querySelectorAll(role === "listitem" ? "li" : `[role='${role}']`)),
  };
}
