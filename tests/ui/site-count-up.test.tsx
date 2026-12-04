// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CountUp, countText } from "@/app/(public)/(site)/_components/CountUp";

type Callback = (entries: { isIntersecting: boolean }[]) => void;
let trigger: () => void = () => {};

function mockEnvironment(reducedMotion: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reducedMotion && query.includes("reduce"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: Callback) {
        trigger = () => this.callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    },
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("countText", () => {
  it("scales the number and keeps thousands separators, decimals, prefix and suffix", () => {
    expect(countText("1,200", 0)).toBe("0");
    expect(countText("1,200", 0.5)).toBe("600");
    expect(countText("1,200", 1)).toBe("1,200");
    expect(countText("12.5", 0.5)).toBe("6.3");
    expect(countText("+300", 1)).toBe("+300");
    expect(countText("18", 0.5)).toBe("9");
  });

  it("returns text that is not a number unchanged, and clamps progress", () => {
    expect(countText("หลายพัน", 0.5)).toBe("หลายพัน");
    expect(countText("1,200", 2)).toBe("1,200");
    expect(countText("1,200", -1)).toBe("0");
  });
});

describe("CountUp", () => {
  beforeEach(() => mockEnvironment(false));

  it("renders the final value for screen readers and as the server text", () => {
    const { container } = render(<CountUp value="1,200" />);
    const readable = [...container.querySelectorAll("span")].find((s) => s.getAttribute("aria-hidden") !== "true");
    expect(readable?.textContent).toBe("1,200");
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("starts from zero, counts up once when scrolled into view, and ends on the real value", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container } = render(<CountUp value="1,200" />);
    const visual = container.querySelector("[aria-hidden='true']") as HTMLElement;
    expect(visual.textContent).toBe("0");
    act(() => trigger());
    act(() => {
      vi.advanceTimersByTime(600);
    });
    const middle = Number((visual.textContent ?? "").replace(/,/g, ""));
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1200);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(visual.textContent).toBe("1,200");
  });

  it("does not animate for people who prefer reduced motion", () => {
    mockEnvironment(true);
    const { container } = render(<CountUp value="1,200" />);
    expect((container.querySelector("[aria-hidden='true']") as HTMLElement).textContent).toBe("1,200");
  });

  it("leaves a value that is not a number alone", () => {
    const { container } = render(<CountUp value="หลายพัน" />);
    expect((container.querySelector("[aria-hidden='true']") as HTMLElement).textContent).toBe("หลายพัน");
  });

  it("shows the final value when the browser has no IntersectionObserver", () => {
    vi.unstubAllGlobals();
    const { container } = render(<CountUp value="18" />);
    expect((container.querySelector("[aria-hidden='true']") as HTMLElement).textContent).toBe("18");
  });
});
