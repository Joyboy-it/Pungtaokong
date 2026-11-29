// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import SiteLayout from "@/app/(public)/(site)/layout";
import HomePage from "@/app/(public)/(site)/page";
import { sitemapPaths } from "@/app/sitemap";
import { NEWS, PROJECTS } from "../helpers/site-fixtures";

afterEach(cleanup);

async function renderSite() {
  return render(await SiteLayout({ children: await HomePage() }));
}

describe("site shell", () => {
  it("shows the donate link in the header and in the mobile bar", async () => {
    await renderSite();
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "บริจาค" }).getAttribute("href")).toBe("/donate");
    const bar = screen.getAllByRole("link", { name: "บริจาค" });
    expect(bar.length).toBe(2);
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

  it("has no dead internal link: every href is a built page or the sign-in page", async () => {
    const { container } = await renderSite();
    const known = new Set([
      ...sitemapPaths({ projects: PROJECTS.map((p) => p.slug), news: NEWS.map((n) => n.slug) }),
      "/login",
    ]);
    const hrefs = [...container.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(known.has(href), href).toBe(true);
  });

  it("has a skip link to the main content and exactly one main landmark", async () => {
    await renderSite();
    expect(screen.getByRole("link", { name: "ข้ามไปที่เนื้อหา" }).getAttribute("href")).toBe("#main");
    expect(screen.getAllByRole("main").length).toBe(1);
  });
});
