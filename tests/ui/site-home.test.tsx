// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const consent = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "pungtaokong-consent" && consent.value !== undefined ? { name, value: consent.value } : undefined,
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import { FacebookFeed } from "@/app/(public)/(site)/_components/FacebookFeed";
import HomePage from "@/app/(public)/(site)/page";
import { resolveConfig } from "@/app/(public)/(site)/config";
import * as data from "@/app/(public)/(site)/site-data";
import { EMPTY_HOME, FULL_HOME, page, PROJECTS, NEWS, TESTIMONIALS, SPONSORS } from "../helpers/site-fixtures";

afterEach(() => {
  consent.value = undefined;
  cleanup();
});

const many = <T,>(items: T[], count: number) => Array.from({ length: count }, (_, i) => items[i % items.length]);

describe("home page", () => {
  it("marks the real home page so its phone embeds can fill the content width", async () => {
    const { container } = render(await HomePage());
    expect(container.querySelector("main")?.getAttribute("data-page")).toBe("home");
  });

  it("has every section in the agreed order", async () => {
    render(await HomePage());
    const order = [
      { name: /ประกาศด่วน/ }, // แถบประกาศด่วน
      { name: "ร่วมกันสร้างโอกาสให้ผู้ที่ต้องการความช่วยเหลือ", level: 1 },
      { name: "โครงการเด่น", level: 2 },
      { name: "ข่าวและกิจกรรมล่าสุด", level: 2 },
      { name: "ติดตามข่าวสารทาง Facebook", level: 2 },
      { name: "อัลบั้มกิจกรรมล่าสุด", level: 2 },
      { name: "วารสารและหนังสือ", level: 2 },
      { name: "วิธีมีส่วนร่วม", level: 2 },
      { name: "สินค้าใหม่", level: 2 },
      { name: "เสียงจากผู้รับประโยชน์และผู้บริจาค", level: 2 },
      { name: "ผู้สนับสนุนหลัก", level: 2 },
    ];
    const nodes = order.map((o) =>
      o.level ? screen.getByRole("heading", { name: o.name, level: o.level }) : screen.getByText(o.name),
    );
    expect(screen.getByRole("region", { name: "ตัวเลขผลงาน" })).toBeTruthy();
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING, String(i)).toBeTruthy();
    }
  });

  it("paints the projects, news and books band with the uploaded photo, and with no photo when none is set", async () => {
    const { container } = render(await HomePage());
    expect(container.querySelector("[data-photo='home']")).toBeNull();
    const id = "55555555-5555-4555-8555-555555555555";
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ homeBand: { imageMediaId: id, imageAlt: "ฉากหลัง" } }));
    cleanup();
    const again = render(await HomePage());
    expect(again.container.querySelector("[data-photo='home']")?.getAttribute("style")).toContain(`/media/${id}`);
  });

  it("shows the latest albums as an editorial photo showcase with rotatable preview photos and a link to all of them", async () => {
    render(await HomePage());
    const section = screen.getByRole("region", { name: "อัลบั้มกิจกรรมล่าสุด" });
    expect(section.querySelectorAll("li").length).toBe(FULL_HOME.albums.items.length);
    const heroLink = within(section).getByRole("link", { name: /งานบุญประจำปี 2569/ });
    expect(heroLink.getAttribute("href")).toBe("/albums/a1");
    expect(section.textContent).toContain("2 ภาพ");
    expect(section.textContent).toContain("1 วิดีโอ");
    expect(section.querySelectorAll("img").length).toBe(3);

    const beforeSrc = heroLink.querySelector("img")?.getAttribute("src");
    fireEvent.click(within(section).getByRole("button", { name: "สลับภาพถัดไป" }));
    const afterSrc = heroLink.querySelector("img")?.getAttribute("src");
    expect(afterSrc).not.toBe(beforeSrc);

    expect(within(section).getByRole("link", { name: /ดูอัลบั้มทั้งหมด/ }).getAttribute("href")).toBe("/albums");
  });

  it("shows the latest books with their cover and a link to all of them", async () => {
    render(await HomePage());
    const section = screen.getByRole("region", { name: "วารสารและหนังสือ" });
    expect(section.querySelectorAll("li").length).toBe(FULL_HOME.books.items.length);
    expect(within(section).getByRole("link", { name: /วารสารมูลนิธิ ฉบับปีใหม่/ }).getAttribute("href")).toBe("/books/b1");
    expect(within(section).getByAltText("ปกหนังสือ วารสารมูลนิธิ ฉบับปีใหม่")).toBeTruthy();
    expect(within(section).getByRole("link", { name: /ดูวารสารและหนังสือทั้งหมด/ }).getAttribute("href")).toBe("/books");
  });

  it("shows new products after ways to support and links to all new products", async () => {
    render(await HomePage());
    const section = screen.getByRole("region", { name: "สินค้าใหม่" });
    expect(section.querySelectorAll("li").length).toBe(FULL_HOME.newProducts.items.length);
    expect(within(section).getByRole("link", { name: /แก้วเก็บอุณหภูมิ/ }).getAttribute("href")).toBe("/products/pr1");
    expect(section.textContent).toContain("350.00 บาท");
    expect(within(section).getByRole("link", { name: /ดูสินค้าใหม่ทั้งหมด/ }).getAttribute("href")).toBe("/products?filter=new");
  });

  it("has one hero button, donate, and no see-our-work button", async () => {
    render(await HomePage());
    const hero = screen.getByRole("region", { name: "ร่วมกันสร้างโอกาสให้ผู้ที่ต้องการความช่วยเหลือ" });
    expect(within(hero).getByRole("link", { name: "บริจาคเลย" }).getAttribute("href")).toBe("/donate");
    expect(within(hero).queryByRole("link", { name: "ดูผลงานของเรา" })).toBeNull();
  });

  it("shows the featured projects with a progress percentage in words, and a link to all of them", async () => {
    render(await HomePage());
    const section = screen.getByRole("region", { name: "โครงการเด่น" });
    expect(section.querySelectorAll("li").length).toBe(FULL_HOME.projects.items.length);
    expect(section.textContent).toMatch(/ความคืบหน้า \d+%/);
    expect(within(section).getByRole("link", { name: /ดูโครงการทั้งหมด/ }).getAttribute("href")).toBe("/projects");
  });

  it("shows each sponsor's name under the logo", async () => {
    render(await HomePage());
    const section = screen.getByRole("region", { name: "ผู้สนับสนุนหลัก" });
    const cards = section.querySelectorAll("li");
    expect(cards.length).toBe(FULL_HOME.sponsors.items.length);
    expect(within(section).getByText("บริษัท ก จำกัด")).toBeTruthy();
    expect(within(section).getByText("ห้างร้าน ข")).toBeTruthy();
    const link = within(section).getByRole("link", { name: "บริษัท ก จำกัด" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(section.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  it("has no scroll strip, scroll buttons, or focusable scroll area in the four card sections", async () => {
    render(await HomePage());
    for (const name of ["โครงการเด่น", "ข่าวและกิจกรรมล่าสุด", "เสียงจากผู้รับประโยชน์และผู้บริจาค", "ผู้สนับสนุนหลัก"]) {
      const section = screen.getByRole("region", { name });
      expect(screen.queryByRole("region", { name: `รายการ${name}` }), name).toBeNull();
      const buttons = within(section).queryAllByRole("button").map((button) => button.textContent);
      expect(buttons, name).toEqual(name === "ข่าวและกิจกรรมล่าสุด" ? ["แสดงฟีด Facebook"] : []);
      expect(section.querySelector("[tabindex]"), name).toBeNull();
    }
  });

  it("keeps the Facebook timeline unloaded until the visitor allows it", async () => {
    const blocked = render(await HomePage());
    const feed = screen.getByRole("complementary", { name: "ติดตามข่าวสารทาง Facebook" });
    expect(blocked.container.querySelector("iframe")).toBeNull();
    expect(feed.textContent).toContain("ฟีด Facebook ยังไม่โหลด");
    expect(within(feed).getByRole("button", { name: "แสดงฟีด Facebook" })).toBeTruthy();

    consent.value = "1.f1.m0";
    cleanup();
    const allowed = render(await HomePage());
    const frame = within(screen.getByRole("complementary", { name: "ติดตามข่าวสารทาง Facebook" })).getByTitle(
      /ไทม์ไลน์ Facebook/,
    );
    const src = new URL(frame.getAttribute("src") as string);
    expect(src.origin + src.pathname).toBe("https://www.facebook.com/plugins/page.php");
    expect(src.searchParams.get("href")).toBe("https://www.facebook.com/profile.php?id=61597256122892");
    expect(allowed.container.querySelectorAll("iframe").length).toBe(1);
    expect(screen.queryByRole("button", { name: "แสดงฟีด Facebook" })).toBeNull();
  });

  it("sizes the Facebook timeline to the frame after consent, not only on the first page load", () => {
    const box = { width: 420, height: 760, top: 0, left: 0, bottom: 760, right: 420, x: 0, y: 0, toJSON: () => ({}) };
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box as DOMRect);
    const props = {
      heading: "ติดตามข่าวสารทาง Facebook",
      pageUrl: "https://www.facebook.com/profile.php?id=61597256122892",
      maps: true,
    };
    const view = render(<FacebookFeed {...props} allowed={false} />);
    expect(document.querySelector("iframe")).toBeNull();
    view.rerender(<FacebookFeed {...props} allowed />);
    const src = new URL(screen.getByTitle(/ไทม์ไลน์ Facebook/).getAttribute("src") ?? "");
    expect(src.searchParams.get("width")).toBe("420");
    expect(src.searchParams.get("height")).toBe("760");
    measure.mockRestore();
  });

  it("recreates the Facebook iframe when its responsive size changes", () => {
    let width = 320;
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        ({
          width,
          height: 560,
          top: 0,
          left: 0,
          bottom: 560,
          right: width,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect,
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor() {}
        observe() {}
        disconnect() {}
      },
    );
    render(
      <FacebookFeed
        allowed
        heading="ติดตามข่าวสารทาง Facebook"
        maps
        pageUrl="https://www.facebook.com/profile.php?id=61597256122892"
      />,
    );
    const first = screen.getByTitle(/ไทม์ไลน์ Facebook/);
    width = 366;
    act(() => window.dispatchEvent(new Event("resize")));
    const next = screen.getByTitle(/ไทม์ไลน์ Facebook/);
    expect(next).not.toBe(first);
    expect(new URL(next.getAttribute("src") ?? "").searchParams.get("width")).toBe("366");
    measure.mockRestore();
    vi.unstubAllGlobals();
  });

  it("does not load the Facebook timeline from a forged consent cookie", async () => {
    consent.value = "nope";
    render(await HomePage());
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "แสดงฟีด Facebook" })).toBeTruthy();
  });
  it("always links to the Facebook page in a new tab without passing the referrer", async () => {
    render(await HomePage());
    const link = screen.getByRole("link", { name: /เปิดเพจบน Facebook/ });
    expect(link.getAttribute("href")).toBe("https://www.facebook.com/profile.php?id=61597256122892");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("uses the page link and heading chosen in the settings", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ facebook: { enabled: true, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" } }),
    );
    render(await HomePage());
    expect(screen.getByRole("heading", { name: "ข่าวจากเพจ", level: 2 })).toBeTruthy();
    expect(screen.getByRole("link", { name: /เปิดเพจบน Facebook/ }).getAttribute("href")).toBe("https://www.facebook.com/foundation");
  });

  it("hides the Facebook feed when the foundation turned it off", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ facebook: { enabled: false, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" } }),
    );
    render(await HomePage());
    expect(screen.queryByRole("complementary", { name: "ข่าวจากเพจ" })).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("heading", { name: "ข่าวและกิจกรรมล่าสุด" })).toBeTruthy();
  });
  it("hides the sections that have nothing published, and the whole news/Facebook block if both are empty", async () => {
    vi.mocked(data.getHome).mockResolvedValueOnce(EMPTY_HOME);
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ facebook: { enabled: false, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" } }),
    );
    render(await HomePage());
    for (const name of ["โครงการเด่น", "ข่าวและกิจกรรมล่าสุด", "ข่าวจากเพจ", "อัลบั้มกิจกรรมล่าสุด", "วารสารและหนังสือ", "สินค้าใหม่", "เสียงจากผู้รับประโยชน์และผู้บริจาค", "ผู้สนับสนุนหลัก"]) {
      expect(screen.queryByRole("heading", { name }), name).toBeNull();
    }
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "วิธีมีส่วนร่วม" })).toBeTruthy();
  });

  it("shows only the first few cards per section and links to the full list when there are more", async () => {
    vi.mocked(data.getHome).mockResolvedValueOnce({
      ...FULL_HOME,
      projects: page(many(PROJECTS, 12), 12),
      news: page(many(NEWS, 12), 12),
      testimonials: page(many(TESTIMONIALS, 12), 12),
      sponsors: page(many(SPONSORS, 12), 30),
    });
    render(await HomePage());
    const count = (name: string) => screen.getByRole("region", { name }).querySelectorAll("li").length;
    expect(count("โครงการเด่น")).toBe(3);
    expect(count("ข่าวและกิจกรรมล่าสุด")).toBe(4);
    expect(count("เสียงจากผู้รับประโยชน์และผู้บริจาค")).toBe(3);
    const sponsorSection = screen.getByRole("region", { name: "ผู้สนับสนุนหลัก" });
    expect(sponsorSection.querySelectorAll("li").length).toBe(12);
    const href = (name: string, link: RegExp) => within(screen.getByRole("region", { name })).getAllByRole("link", { name: link })[0]?.getAttribute("href");
    expect(href("โครงการเด่น", /ดูโครงการทั้งหมด/)).toBe("/projects");
    expect(href("ข่าวและกิจกรรมล่าสุด", /ดูข่าวทั้งหมด/)).toBe("/news");
    expect(href("เสียงจากผู้รับประโยชน์และผู้บริจาค", /ดูทั้งหมด/)).toBe("/stories");
    expect(href("ผู้สนับสนุนหลัก", /ดูทั้งหมด/)).toBe("/sponsors");
  });

  it("shows every sponsor sent to the home page and does not keep the stored order", async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: `s${i}`,
      name: `ผู้สนับสนุน ${i}`,
      linkUrl: null,
      logoMediaId: null,
    }));
    vi.mocked(data.getHome).mockResolvedValueOnce({ ...FULL_HOME, sponsors: page(items, 80) });
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(await HomePage());
    const section = screen.getByRole("region", { name: "ผู้สนับสนุนหลัก" });
    const names = within(section).getAllByText(/ผู้สนับสนุน \d+/).map((node) => node.textContent);
    expect(names).toHaveLength(60);
    expect(names[0]).not.toBe("ผู้สนับสนุน 0");
    expect(within(section).getAllByRole("link", { name: /ดูทั้งหมด/ }).length).toBeGreaterThan(0);
    vi.spyOn(Math, "random").mockRestore();
  });

  it("shows a link to the full testimonials/sponsors list only when there are more than shown", async () => {
    vi.mocked(data.getHome).mockResolvedValueOnce({
      ...FULL_HOME,
      sponsors: page(FULL_HOME.sponsors.items, 30),
      testimonials: page(FULL_HOME.testimonials.items),
    });
    render(await HomePage());
    const sponsorLinks = within(screen.getByRole("region", { name: "ผู้สนับสนุนหลัก" })).getAllByRole("link", { name: /ดูทั้งหมด/ });
    expect(sponsorLinks.length).toBeGreaterThan(0);
    expect(sponsorLinks.every((link) => link.getAttribute("href") === "/sponsors")).toBe(true);
    expect(within(screen.getByRole("region", { name: "เสียงจากผู้รับประโยชน์และผู้บริจาค" })).queryByRole("link")).toBeNull();
  });

  const NOTICE_SETTING = { enabled: true, text: "ประกาศของเรา", linkLabel: "อ่านต่อ", linkHref: "/news", showUntil: null } as const;
  const HERO_SETTING = {
    heading: "หัวข้อของเรา",
    lead: "ข้อความนำของเรา",
    imageMediaId: null,
    imageAlt: "",
    primaryLabel: "บริจาคเลย",
  } as const;

  it("hides the notice bar when the foundation turned it off", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: { ...NOTICE_SETTING, enabled: false } }));
    render(await HomePage());
    expect(screen.queryByText(/ประกาศด่วน/)).toBeNull();
    expect(screen.queryByText("ประกาศของเรา")).toBeNull();
  });

  it("links the notice bar to the page chosen in the settings", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: NOTICE_SETTING }));
    render(await HomePage());
    expect(screen.getByRole("link", { name: "อ่านต่อ" }).getAttribute("href")).toBe("/news");
  });

  it("shows no link in the notice bar when the link text is empty", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: { ...NOTICE_SETTING, linkLabel: "" } }));
    render(await HomePage());
    expect(screen.getByText("ประกาศของเรา")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "อ่านต่อ" })).toBeNull();
  });

  describe("notice end date", () => {
    afterEach(() => vi.useRealTimers());

    it("still shows the bar on the last day, until the end of that day in Thai time", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-31T16:59:00.000Z")); // 31 ธ.ค. 23:59 น.
      vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: { ...NOTICE_SETTING, showUntil: "2026-12-31" } }));
      render(await HomePage());
      expect(screen.getByText("ประกาศของเรา")).toBeTruthy();
    });

    it("hides the bar once the end date has passed, even if the cached config still has it", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-31T17:00:00.000Z")); // 1 ม.ค. 00:00 น.
      vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ notice: { ...NOTICE_SETTING, showUntil: "2026-12-31" } }));
      render(await HomePage());
      expect(screen.queryByText("ประกาศของเรา")).toBeNull();
    });
  });

  it("uses the hero button text from the settings and still goes to the donate page", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(resolveConfig({ hero: { ...HERO_SETTING, primaryLabel: "ช่วยเลย" } }));
    render(await HomePage());
    expect(screen.getByRole("link", { name: "ช่วยเลย" }).getAttribute("href")).toBe("/donate");
    expect(screen.queryByRole("link", { name: "ดูผลงานของเรา" })).toBeNull();
  });

  it("uses the published hero text and an uploaded image with its description", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({
        hero: { ...HERO_SETTING, imageMediaId: "33333333-3333-4333-8333-333333333333", imageAlt: "ภาพกิจกรรม" },
      }),
    );
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("หัวข้อของเรา");
    const image = screen.getByAltText("ภาพกิจกรรม");
    expect(image.getAttribute("src")).toBe("/media/33333333-3333-4333-8333-333333333333");
  });

  it("uses no carousel, slider, or auto-advancing controls", async () => {
    const { container } = render(await HomePage());
    expect(container.querySelector("[aria-roledescription='carousel']")).toBeNull();
    expect(container.querySelector("marquee")).toBeNull();
  });
});
