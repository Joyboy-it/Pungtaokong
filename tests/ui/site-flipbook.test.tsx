// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (event: { data: unknown }) => void;

const fake = vi.hoisted(() => ({
  instances: [] as {
    settings: Record<string, unknown>;
    block: HTMLElement;
    getOrientation: () => string;
    emit(event: string, data: unknown): void;
    flipNext: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    flipPrev: ReturnType<typeof vi.fn>;
    turnToPage: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }[],
  failConstruct: false,
  rectLeft: 0,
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
    getRender() {
      return { getRect: () => ({ left: fake.rectLeft, pageWidth: 400 }) };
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
  fake.rectLeft = 0;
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

  it("keeps zoom and fullscreen above the book, away from the page turn buttons", async () => {
    mount();
    await ready();
    const zoom = screen.getByRole("button", { name: "ขยายภาพ" });
    const stage = screen.getByRole("group", { name: /ใช้ปุ่มลูกศร/ });
    const next = screen.getByRole("button", { name: "หน้าถัดไป" });
    expect(zoom.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(zoom.parentElement).not.toBe(next.parentElement);
    expect(screen.getByRole("button", { name: "เต็มจอ" }).parentElement).toBe(zoom.parentElement);
  });

  it("leaves the enlarged page where it was dropped instead of following the mouse", async () => {
    HTMLElement.prototype.setPointerCapture ??= () => {};
    mount();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "ขยายภาพ" }));
    const dialog = screen.getByRole("dialog", { name: /ขยายภาพ/ });
    const viewport = dialog.firstElementChild as HTMLElement;
    const sheet = viewport.firstElementChild as HTMLElement;
    const fire = (type: string, x: number, y: number, buttons: number) => {
      act(() => {
        viewport.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, buttons, pointerId: 1 }));
      });
    };
    fire("pointerdown", 10, 10, 1);
    fire("pointermove", 40, 25, 1);
    fire("pointerup", 40, 25, 0);
    expect(sheet.style.transform).toBe("translate(30px, 15px)");
    fire("pointermove", 100, 80, 0);
    expect(sheet.style.transform).toBe("translate(30px, 15px)");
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

  describe("closed book", () => {
    const pageWidthPx = 400;
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const width = this.dataset?.page ? pageWidthPx : 0;
        return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, width, height: 0, toJSON: () => ({}) } as DOMRect;
      });
    });
    afterEach(() => vi.restoreAllMocks());

    it("centres the cover, which page-flip puts on the right half, so the book does not look half missing", async () => {
      mount();
      const flip = await ready();
      await waitFor(() => expect(flip.block.style.transform).toBe("translateX(-200px)"));
    });

    it("lets the open spread sit in the middle, and centres a back cover that is alone on the left", async () => {
      mount();
      const flip = await ready();
      act(() => flip.emit("flip", 4));
      expect(flip.block.style.transform).toBe("");
      act(() => flip.emit("flip", N - 1));
      expect(flip.block.style.transform).toBe("translateX(200px)");
    });

    it("does not shift the single page shown on a narrow screen", async () => {
      mount();
      const flip = await ready();
      flip.getOrientation = () => "portrait";
      act(() => flip.emit("changeOrientation", "portrait"));
      expect(flip.block.style.transform).toBe("");
    });
  });

  it("tells the stylesheet where the book starts, because page-flip draws the left page of a turning cover at 0", async () => {
    fake.rectLeft = 120;
    mount();
    const flip = await ready();
    expect(flip.block.style.getPropertyValue("--book-left")).toBe("120px");
    fake.rectLeft = 80;
    act(() => flip.emit("flip", 2));
    expect(flip.block.style.getPropertyValue("--book-left")).toBe("80px");
  });

  it("lists the thumbnails before the book so they sit on the left", async () => {
    mount();
    await ready();
    const nav = screen.getByRole("navigation", { name: "เลือกหน้าที่ต้องการอ่าน" });
    const stage = screen.getByRole("group", { name: /ใช้ปุ่มลูกศร/ });
    expect(nav.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("hides and shows the thumbnail sidebar and tells the book to resize", async () => {
    mount();
    const flip = await ready();
    const toggle = screen.getByRole("button", { name: "ซ่อนภาพย่อ" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const before = flip.update.mock.calls.length;

    await userEvent.click(toggle);
    const reopen = screen.getByRole("button", { name: "แสดงภาพย่อ" });
    expect(reopen.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "ไปยังหน้า 7" })).toBeNull();
    await waitFor(() => expect(flip.update.mock.calls.length).toBeGreaterThan(before));

    await userEvent.click(reopen);
    expect(screen.getByRole("button", { name: "ไปยังหน้า 7" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ซ่อนภาพย่อ" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("starts with the sidebar closed on a screen narrower than 1100px", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: !query.includes("min-width"), addEventListener() {}, removeEventListener() {} }));
    mount();
    await ready();
    await waitFor(() => expect(screen.getByRole("button", { name: "แสดงภาพย่อ" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "ไปยังหน้า 7" })).toBeNull();
  });

  describe("reading mode", () => {
    const original = { enabled: Object.getOwnPropertyDescriptor(document, "fullscreenEnabled"), element: Object.getOwnPropertyDescriptor(document, "fullscreenElement") };
    afterEach(() => {
      for (const [key, descriptor] of [["fullscreenEnabled", original.enabled], ["fullscreenElement", original.element]] as const) {
        if (descriptor) Object.defineProperty(document, key, descriptor);
        else delete (document as unknown as Record<string, unknown>)[key];
      }
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).requestFullscreen;
      document.documentElement.style.overflow = "";
    });

    it("asks the browser for fullscreen when it can", async () => {
      Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
      const request = vi.fn(() => Promise.resolve());
      (HTMLElement.prototype as unknown as Record<string, unknown>).requestFullscreen = request;
      mount();
      await ready();
      await userEvent.click(screen.getByRole("button", { name: "เต็มจอ" }));
      expect(request).toHaveBeenCalledTimes(1);
    });

    it("falls back to a full-window reading mode where fullscreen is not available, and Esc leaves it", async () => {
      mount();
      await ready();
      const reader = screen.getByRole("region", { name: /อ่านหนังสือ/ });
      expect(reader.hasAttribute("data-immersive")).toBe(false);

      await userEvent.click(screen.getByRole("button", { name: "เต็มจอ" }));
      expect(reader.hasAttribute("data-immersive")).toBe(true);
      expect(document.documentElement.style.overflow).toBe("hidden");
      expect(screen.getByRole("button", { name: "ออกจากเต็มจอ" })).toBeTruthy();

      await userEvent.keyboard("{Escape}");
      expect(reader.hasAttribute("data-immersive")).toBe(false);
      expect(document.documentElement.style.overflow).toBe("");
    });

    it("starts the reading mode without the sidebar and brings it back on exit", async () => {
      mount();
      await ready();
      expect(screen.getByRole("button", { name: "ซ่อนภาพย่อ" })).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "เต็มจอ" }));
      expect(screen.getByRole("button", { name: "แสดงภาพย่อ" })).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "แสดงภาพย่อ" }));
      expect(screen.getByRole("button", { name: "ไปยังหน้า 7" })).toBeTruthy();
      await userEvent.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "ซ่อนภาพย่อ" })).toBeTruthy();
    });

    it("closes only the zoom first when Esc is pressed in the fallback reading mode", async () => {
      mount();
      await ready();
      const reader = screen.getByRole("region", { name: /อ่านหนังสือ/ });
      await userEvent.click(screen.getByRole("button", { name: "เต็มจอ" }));
      await userEvent.click(screen.getByRole("button", { name: "ขยายภาพ" }));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(reader.hasAttribute("data-immersive")).toBe(true);
      await userEvent.keyboard("{Escape}");
      expect(reader.hasAttribute("data-immersive")).toBe(false);
    });
  });

  it("tells the visitor when the flip book cannot start", async () => {
    fake.failConstruct = true;
    mount();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "โหลดหน้านี้ใหม่" })).toBeTruthy();
  });
});
