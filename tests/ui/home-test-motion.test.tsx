// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionController } from "@/app/(public)/(site)/home-test/_components/MotionController";
import { reveal } from "@/app/(public)/(site)/home-test/reveal";

type Entry = { target: Element; isIntersecting: boolean };
let callback: (entries: Entry[]) => void = () => {};
let observerOptions: { rootMargin?: string } = {};
const observed = new Set<Element>();
const unobserved: Element[] = [];
let disconnected = false;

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
      constructor(cb: (entries: Entry[]) => void, options: { rootMargin?: string } = {}) {
        callback = cb;
        observerOptions = options;
      }
      observe(el: Element) {
        observed.add(el);
      }
      unobserve(el: Element) {
        unobserved.push(el);
      }
      disconnect() {
        disconnected = true;
      }
    },
  );
}

/** ตั้งตำแหน่งบนของกล่องเทียบกับจอ (jsdom ไม่มีการจัดวาง) */
function placeAt(el: Element | null, top: number) {
  if (!el) return;
  el.getBoundingClientRect = () => ({ top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top, toJSON() {} });
}

const BELOW_FOLD = 1500;

function below(testId = "below") {
  return <div data-reveal="up" data-testid={testId} ref={(el) => placeAt(el, BELOW_FOLD)} />;
}

beforeEach(() => {
  observed.clear();
  unobserved.length = 0;
  disconnected = false;
  window.innerHeight = 800;
  mockEnvironment(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("reveal helper", () => {
  it("marks an element with its effect and a delay in milliseconds", () => {
    expect(reveal("up")).toEqual({ "data-reveal": "up" });
    expect(reveal("left", 2)).toEqual({ "data-reveal": "left", style: { "--reveal-delay": "180ms" } });
  });
});

describe("MotionController", () => {
  it("hides only the elements that start below the fold, and leaves the others visible", () => {
    const view = render(
      <div>
        <div data-reveal="up" data-testid="above" ref={(el) => placeAt(el, 100)} />
        {below()}
        <MotionController />
      </div>,
    );
    expect(view.getByTestId("above").hasAttribute("data-state")).toBe(false);
    expect(view.getByTestId("below").getAttribute("data-state")).toBe("hidden");
    expect(observed.has(view.getByTestId("below"))).toBe(true);
    expect(observed.has(view.getByTestId("above"))).toBe(false);
  });

  it("shows an element once when it scrolls into view and then stops watching it", () => {
    const view = render(
      <div>
        {below()}
        <MotionController />
      </div>,
    );
    const target = view.getByTestId("below");
    act(() => callback([{ target, isIntersecting: false }]));
    expect(target.getAttribute("data-state")).toBe("hidden");
    act(() => callback([{ target, isIntersecting: true }]));
    expect(target.getAttribute("data-state")).toBe("shown");
    expect(unobserved).toContain(target);
  });

  it("keeps watching far above the viewport, so elements the reader jumps past are still shown", () => {
    render(
      <div>
        {below()}
        <MotionController />
      </div>,
    );
    // ผู้ชมที่กระโดดข้ามไปล่างสุดทันทีไม่เคยทำให้ตัวกลางทางตัดผ่านเส้นขอบล่างทีละตัว ขอบบนจึงต้องขยายขึ้นไปครอบพื้นที่เหนือจอทั้งหมด
    const [topMargin] = (observerOptions.rootMargin ?? "").split(" ");
    expect(Number.parseInt(topMargin ?? "0", 10)).toBeGreaterThanOrEqual(50000);
  });

  it("does nothing for people who prefer reduced motion", () => {
    mockEnvironment(true);
    const view = render(
      <div>
        {below()}
        <MotionController />
      </div>,
    );
    expect(view.getByTestId("below").hasAttribute("data-state")).toBe(false);
    expect(observed.size).toBe(0);
  });

  it("leaves everything visible when the browser has no IntersectionObserver", () => {
    vi.unstubAllGlobals();
    window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const view = render(
      <div>
        {below()}
        <MotionController />
      </div>,
    );
    expect(view.getByTestId("below").hasAttribute("data-state")).toBe(false);
  });

  it("restores visibility and disconnects on unmount", () => {
    const view = render(
      <div>
        {below()}
        <MotionController />
      </div>,
    );
    const target = view.getByTestId("below");
    expect(target.getAttribute("data-state")).toBe("hidden");
    view.unmount();
    expect(disconnected).toBe(true);
    expect(target.hasAttribute("data-state")).toBe(false);
  });
});

describe("home-test responsive layout", () => {
  it("uses two columns for news and Facebook on tablets so the Facebook plugin stays within its 500px limit", () => {
    const css = readFileSync("src/app/(public)/(site)/home-test/home-test.module.css", "utf8");
    const tablet = css.match(/@media \(min-width: 768px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(tablet).toContain(".newsBoard");
    expect(tablet).toContain("grid-template-columns:");
  });
});
