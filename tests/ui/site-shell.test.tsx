// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const consent = vi.hoisted(() => ({ value: undefined as string | undefined, set: vi.fn() }));
const pathname = vi.hoisted(() => ({ value: "/" }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "pungtaokong-consent" && consent.value !== undefined ? { name, value: consent.value } : undefined,
    set: consent.set,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => pathname.value,
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import { SiteFooter } from "@/app/(public)/(site)/_components/SiteFooter";
import { SiteHeader } from "@/app/(public)/(site)/_components/SiteHeader";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { FOUNDATION_NAME, TAGLINE } from "@/app/(public)/(site)/content";
import SiteLayout, { generateMetadata } from "@/app/(public)/(site)/layout";
import HomePage from "@/app/(public)/(site)/page";
import styles from "@/app/(public)/(site)/site.module.css";
import * as data from "@/app/(public)/(site)/site-data";
import { sitemapPaths } from "@/app/sitemap";
import { ALBUMS, BOOKS, NEWS, PRODUCTS, PROJECTS } from "../helpers/site-fixtures";

afterEach(() => {
  consent.value = undefined;
  pathname.value = "/";
  consent.set.mockClear();
  cleanup();
});

async function renderSite() {
  return render(await SiteLayout({ children: await HomePage() }));
}

describe("site shell", () => {
  it("keeps donate in the page content and out of a bar under the cookie notice", async () => {
    await renderSite();
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("link", { name: "บริจาค" })).toBeNull();
    expect(within(header).getAllByRole("link", { name: "เข้าสู่ระบบ" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "บริจาค" })).toBeNull();
    expect(screen.getByRole("link", { name: "บริจาคเลย" })).toBeTruthy();
  });

  it("shows the uploaded logo as the brand, named after the foundation", () => {
    render(<SiteHeader identity={{ name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "/media/abc" }} />);
    const brand = within(screen.getByRole("banner")).getByRole("link", { name: "มูลนิธิตัวอย่าง" });
    expect(brand.getAttribute("href")).toBe("/");
    const logo = brand.querySelector("img");
    expect(logo?.getAttribute("src")).toBe("/media/abc");
    expect(logo?.getAttribute("alt")).toBe("มูลนิธิตัวอย่าง");
  });

  it("marks the current section in the desktop menu and the phone menu", () => {
    pathname.value = "/projects/abc";
    render(<SiteHeader identity={{ name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "" }} />);
    for (const name of ["เมนูหลัก", "เมนูหลักบนมือถือ"]) {
      const nav = screen.getByRole("navigation", { name });
      expect(within(nav).getByRole("link", { name: "โครงการและกิจกรรม" }).getAttribute("aria-current")).toBe("page");
      expect(within(nav).getByRole("link", { name: "เกี่ยวกับเรา" }).getAttribute("aria-current")).toBeNull();
      expect(within(nav).getByRole("link", { name: "ข่าวสารและบทความ" }).getAttribute("aria-current")).toBeNull();
      expect(within(nav).getByRole("link", { name: "วารสารและหนังสือ" }).getAttribute("aria-current")).toBeNull();
      expect(within(nav).getByRole("link", { name: "ติดต่อเรา" }).getAttribute("aria-current")).toBeNull();
    }
  });

  it("highlights no section on the home page", () => {
    pathname.value = "/";
    render(<SiteHeader identity={{ name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "" }} />);
    expect(within(screen.getByRole("banner")).queryByRole("link", { current: "page" })).toBeNull();
  });

  it("shows an icon, still named after the foundation, until a logo is set", () => {
    render(<SiteHeader identity={{ name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "" }} />);
    const brand = within(screen.getByRole("banner")).getByRole("link", { name: "มูลนิธิตัวอย่าง" });
    expect(brand.querySelector("img")).toBeNull();
    expect(brand.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("names the footer after the foundation from the settings", async () => {
    render(
      <SiteFooter
        config={{ ...resolveConfig({}), identity: { name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "" } }}
        facebookAllowed={false}
        mapsAllowed={false}
      />,
    );
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("heading", { name: "ติดต่อ มูลนิธิตัวอย่าง" })).toBeTruthy();
    expect(footer.textContent).toContain("© มูลนิธิตัวอย่าง");
  });

  it("builds the page title and description from the foundation identity", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toEqual({ default: FOUNDATION_NAME, template: `%s | ${FOUNDATION_NAME}` });
    expect(meta.description).toBe(TAGLINE);
    expect(meta.icons).toBeUndefined();
  });

  it("links to the sign-in page from the header and the footer", async () => {
    await renderSite();
    const header = screen.getByRole("banner");
    const footer = screen.getByRole("contentinfo");
    expect(within(header).getAllByRole("link", { name: "เข้าสู่ระบบ" })[0].getAttribute("href")).toBe("/login");
    expect(within(footer).getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe("/login");
  });

  it("links the privacy policy in the footer", async () => {
    await renderSite();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: /PDPA/ }).getAttribute("href")).toBe("/privacy");
  });

  it("keeps the footer map unloaded until the visitor allows it", async () => {
    await renderSite();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).queryByTitle("แผนที่มูลนิธิ")).toBeNull();
    expect(footer.textContent).toContain("แผนที่ยังไม่โหลด");
    expect(within(footer).getByRole("button", { name: "แสดงแผนที่" })).toBeTruthy();
    const link = within(footer).getByRole("link", { name: /เปิดใน Google Maps/ });
    expect(link.getAttribute("href")).toBe("https://www.google.com/maps/search/?api=1&query=13.6496069,100.5209709");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect((footer.querySelector("#footer-contact")?.compareDocumentPosition(link) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    consent.value = "1.f0.m1";
    cleanup();
    await renderSite();
    const frame = within(screen.getByRole("contentinfo")).getByTitle("แผนที่มูลนิธิ");
    expect(frame.getAttribute("src")).toContain("https://www.google.com/maps/embed?pb=");
    expect(within(screen.getByRole("contentinfo")).queryByRole("button", { name: "แสดงแผนที่" })).toBeNull();
  });

  it("does not load the footer map when only Facebook is allowed", async () => {
    consent.value = "1.f1.m0";
    await renderSite();
    expect(within(screen.getByRole("contentinfo")).queryByTitle("แผนที่มูลนิธิ")).toBeNull();
    expect(document.querySelector("iframe[src*='facebook.com/plugins/page.php']")).toBeTruthy();
  });

  it("does not load the footer map from a forged consent cookie", async () => {
    consent.value = "nope";
    await renderSite();
    expect(document.querySelector("iframe[src*='google.com/maps/embed']")).toBeNull();
  });

  it("does not write a consent cookie just by rendering the site", async () => {
    await renderSite();
    expect(consent.set).not.toHaveBeenCalled();
  });

  it("hides the map controls when no map is set", () => {
    render(
      <SiteFooter
        config={{
          ...resolveConfig({ contact: { address: "ก", phone: "", email: "", hours: "", lineOa: "", mapUrl: null } }),
          identity: { name: "มูลนิธิตัวอย่าง", tagline: "ก", logoSrc: "" },
        }}
        facebookAllowed={false}
        mapsAllowed={false}
      />,
    );
    expect(screen.queryByTitle("แผนที่มูลนิธิ")).toBeNull();
    expect(screen.queryByRole("button", { name: "แสดงแผนที่" })).toBeNull();
    expect(screen.queryByRole("link", { name: /เปิดใน Google Maps/ })).toBeNull();
  });

  it("has no dead internal link: every href is a built page or the sign-in page", async () => {
    const { container } = await renderSite();
    const known = new Set([
      ...sitemapPaths({
        projects: PROJECTS.map((p) => p.slug),
        news: NEWS.map((n) => n.slug),
        albums: ALBUMS.map((a) => a.slug),
        books: BOOKS.map((b) => b.slug),
        products: PRODUCTS.map((p) => p.slug),
      }),
      "/login",
    ]);
    const hrefs = [...container.querySelectorAll("a[href^='/']")].map((a) => (a.getAttribute("href") ?? "").split("?")[0]);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(known.has(href), href).toBe(true);
  });

  it("has a skip link to the main content and exactly one main landmark", async () => {
    await renderSite();
    expect(screen.getByRole("link", { name: "ข้ามไปที่เนื้อหา" }).getAttribute("href")).toBe("#main");
    expect(screen.getAllByRole("main").length).toBe(1);
  });

  it("asks about embeds in a floating card that does not lock the page", async () => {
    await renderSite();
    const notice = screen.getByRole("region", { name: "การใช้คุกกี้" });
    expect(notice.className).toContain(styles.consent);
    expect(notice.getAttribute("role")).toBeNull();
    expect(notice.getAttribute("aria-modal")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[aria-modal]")).toBeNull();
    expect(notice.textContent).toContain("เว็บไซต์นี้ใช้คุกกี้");
    expect(notice.textContent).toContain("เราไม่ใช้คุกกี้เพื่อการโฆษณาหรือวิเคราะห์การเข้าชม");
    expect(within(notice).getByRole("button", { name: "ยอมรับทั้งหมด" })).toBeTruthy();
    expect(within(notice).getByRole("button", { name: "ใช้เฉพาะที่จำเป็น" })).toBeTruthy();
    expect(within(notice).getByRole("link", { name: "นโยบายข้อมูลส่วนบุคคล" }).getAttribute("href")).toBe("/privacy");
    const css = readFileSync("src/app/(public)/(site)/site.module.css", "utf8");
    const block = css.slice(css.indexOf(".consent {"), css.indexOf("}", css.indexOf(".consent {")));
    expect(block).toContain("position: fixed");
    expect(block).not.toMatch(/animation|FACC15|site-donate/);
    const motion = css.match(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g) ?? [];
    expect(motion.some((rule) => rule.includes(".consent") && rule.includes("animation:"))).toBe(true);

    const user = userEvent.setup();
    await user.click(within(notice).getByRole("button", { name: "ยอมรับทั้งหมด" }));
    expect(consent.set).toHaveBeenCalledWith("pungtaokong-consent", "2.f1.m1.y1", {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 180,
    });
  });

  it("hides the question after a necessary-only choice and keeps the outside links", async () => {
    consent.value = "1.f0.m0";
    await renderSite();
    expect(screen.queryByRole("region", { name: "การใช้คุกกี้" })).toBeNull();
    expect(screen.getByRole("link", { name: /เปิดเพจบน Facebook/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /เปิดใน Google Maps/ })).toBeTruthy();
  });

  it("does not ask when nothing is embedded", async () => {
    const config = resolveConfig({
      facebook: { enabled: false, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" },
      contact: { address: "ก", phone: "", email: "", hours: "", lineOa: "", mapUrl: null },
    });
    vi.mocked(data.getConfig).mockResolvedValueOnce(config);
    vi.mocked(data.getConfig).mockResolvedValueOnce(config);
    await renderSite();
    expect(screen.queryByRole("region", { name: "การใช้คุกกี้" })).toBeNull();
    expect(screen.queryByRole("button", { name: "แสดงฟีด Facebook" })).toBeNull();
    expect(screen.queryByRole("button", { name: "แสดงแผนที่" })).toBeNull();
  });
});
