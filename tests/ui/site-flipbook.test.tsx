// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (event: { data: unknown }) => void;

const fake = vi.hoisted(() => ({
  instances: [] as {
    settings: Record<string, unknown>;
    emit(event: string, data: unknown): void;
    flipNext: ReturnType<typeof vi.fn>;
    flipPrev: ReturnType<typeof vi.fn>;
    turnToPage: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }[],
  failConstruct: false,
}));

vi.mock("page-flip", () => ({
  PageFlip: class {
    handlers: Record<string, Handler[]> = {};
    flipNext = vi.fn();
    flipPrev = vi.fn();
    update = vi.fn();
    destroy = vi.fn();
    turnToPage = vi.fn((page: number) => this.emit("flip", page));
    constructor(
      readonly block: HTMLElement,
      readonly settings: Record<string, unknown>,
    ) {
      if (fake.failConstruct) throw new Error("boom");
      fake.instances.push(this);
    }
    loadFromHTML(items: HTMLElement[]) {
      for (const item of items) this.block.appendChild(item);
    }
    on(event: string, handler: Handler) {
      (this.handlers[event] ??= []).push(handler);
      return this;
    }
    emit(event: string, data: unknown) {
      for (const handler of this.handlers[event] ?? []) handler({ data });
    }
    getCurrentPageIndex() {
      return 0;
    }
    getOrientation() {
      return "landscape";
    }
  },
}));

import { renderToString } from "react-dom/server";
import { FlipBook } from "@/app/(public)/(site)/_components/FlipBook";

const N = 12;
const full = Array.from({ length: N }, (_, i) => `full-${i}`);
const thumbs = Array.from({ length: N }, (_, i) => `thumb-${i}`);

type FakeImage = { src: string; onload: (() => void) | null; onerror: (() => void) | null };
let images: FakeImage[];

const pageImg = (n: number) => document.querySelector<HTMLImageElement>(`[data-page="${n}"] img`)!;
const requested = () => images.map((image) => image.src).filter(Boolean);

function mount() {
  return render(<FlipBook title="วารสารทดสอบ" pageMediaIds={full} thumbMediaIds={thumbs} pageWidth={800} pageHeight={1131} />);
}

async function ready() {
  await waitFor(() => expect(fake.instances.length).toBe(1));
  return fake.instances[0]!;
}

beforeEach(() => {
  fake.instances.length = 0;
  fake.failConstruct = false;
  images = [];
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        images.push(this);
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FlipBook", () => {
  it("creates a placeholder for every page but only loads the pages near the first one", async () => {
    mount();
    await ready();
    expect(document.querySelectorAll("[data-page]").length).toBe(N);
    // หน้า 1 ถึง 4 (ปัจจุบัน 0 + ล่วงหน้า 3 หน้า) เท่านั้น
    expect(requested()).toEqual(["/media/full-0", "/media/full-1", "/media/full-2", "/media/full-3"]);
    expect(pageImg(1).getAttribute("src")).toBe("/media/thumb-0");
    expect(pageImg(5).getAttribute("src")).toBeNull();
  });

  it("shows the thumbnail first and swaps in the full image when it has loaded", async () => {
    mount();
    await ready();
    expect(pageImg(1).getAttribute("src")).toBe("/media/thumb-0");
    act(() => images[0]!.onload?.());
    expect(pageImg(1).getAttribute("src")).toBe("/media/full-0");
    expect(pageImg(1).hidden).toBe(false);
  });

  it("loads further pages as the reader moves on and releases pages that are far away", async () => {
    mount();
    const flip = await ready();
    act(() => images.forEach((image) => image.onload?.()));
    expect(pageImg(1).getAttribute("src")).toBe("/media/full-0");

    act(() => flip.emit("flip", 11));
    expect(requested()).toContain("/media/full-11");
    // หน้า 1 ห่างเกิน 8 หน้า ปล่อยภาพทิ้ง
    expect(pageImg(1).getAttribute("src")).toBeNull();
    expect(pageImg(1).hidden).toBe(true);
  });

  it("shows a per-page error with a retry button that loads that page again", async () => {
    mount();
    await ready();
    act(() => images[1]!.onerror?.());
    expect(screen.getByText("โหลดหน้า 2 ไม่สำเร็จ")).toBeTruthy();
    const before = images.length;
    await userEvent.click(screen.getByRole("button", { name: "ลองโหลดหน้านี้อีกครั้ง" }));
    expect(images.length).toBe(before + 1);
    expect(images.at(-1)!.src).toBe("/media/full-1");
  });

  it("announces the current page and disables previous on the first page", async () => {
    mount();
    const flip = await ready();
    expect(screen.getByText("หน้า 1 จาก 12").getAttribute("aria-live")).toBe("polite");
    expect((screen.getByRole("button", { name: /หน้าก่อนหน้า/ }) as HTMLButtonElement).disabled).toBe(true);
    act(() => flip.emit("flip", 4));
    expect(screen.getByText("หน้า 5–6 จาก 12")).toBeTruthy();
    expect((screen.getByRole("button", { name: /หน้าก่อนหน้า/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("turns pages with the buttons and the keyboard", async () => {
    mount();
    const flip = await ready();
    await userEvent.click(screen.getByRole("button", { name: /หน้าถัดไป/ }));
    expect(flip.flipNext).toHaveBeenCalledTimes(1);
    const stage = screen.getByRole("group", { name: /ใช้ปุ่มลูกศร/ });
    stage.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(flip.flipNext).toHaveBeenCalledTimes(2);
    await userEvent.keyboard("{ArrowLeft}");
    expect(flip.flipPrev).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{End}");
    expect(flip.turnToPage).toHaveBeenLastCalledWith(N - 1);
  });

  it("jumps to a page from the thumbnail list", async () => {
    mount();
    const flip = await ready();
    await userEvent.click(screen.getByRole("button", { name: "ไปยังหน้า 7" }));
    expect(flip.turnToPage).toHaveBeenCalledWith(6);
    expect(requested()).toContain("/media/full-6");
  });

  it("turns off flip animation and shadows when the visitor prefers reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    mount();
    const flip = await ready();
    expect(flip.settings.flippingTime).toBe(1);
    expect(flip.settings.drawShadow).toBe(false);
  });

  it("uses a realistic flip with shadows by default, one page below the tablet width and a cover", async () => {
    mount();
    const flip = await ready();
    expect(flip.settings).toMatchObject({ drawShadow: true, flippingTime: 700, showCover: true, usePortrait: true, size: "stretch", minWidth: 384 });
  });

  it("destroys the flip instance when it unmounts", async () => {
    const view = mount();
    const flip = await ready();
    view.unmount();
    expect(flip.destroy).toHaveBeenCalled();
  });

  it("opens the current page larger, zooms further, and closes", async () => {
    mount();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "ขยายภาพ" }));
    const dialog = screen.getByRole("dialog", { name: /ขยายภาพ/ });
    const image = dialog.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/media/full-0");
    expect(image?.getAttribute("alt")).toContain("200");
    await userEvent.click(screen.getByRole("button", { name: "ขยายเพิ่ม" }));
    expect(screen.getByText("ขยาย 300%")).toBeTruthy();
    expect((screen.getByRole("button", { name: "ขยายเพิ่ม" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "ปิดการขยาย" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders the fullscreen button in the server HTML so hydration does not have to insert it", () => {
    const html = renderToString(<FlipBook title="วารสารทดสอบ" pageMediaIds={full} thumbMediaIds={thumbs} pageWidth={800} pageHeight={1131} />);
    expect(html).toContain("เต็มจอ");
  });

  it("tells the visitor when the flip book cannot start", async () => {
    fake.failConstruct = true;
    mount();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "โหลดหน้านี้ใหม่" })).toBeTruthy();
  });
});
