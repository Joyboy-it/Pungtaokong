import { describe, expect, it } from "vitest";
import { SITE_NAV_ALL, siteNavItems } from "@/app/(public)/(site)/site-nav";

describe("siteNavItems", () => {
  it("lists only pages that are built", () => {
    const items = siteNavItems();
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.built)).toBe(true);
    expect(items.map((i) => i.href)).toEqual(["/about", "/projects", "/news", "/albums", "/books", "/products", "/members", "/contact"]);
  });

  it("keeps the later-phase pages in the sitemap list but out of the menu", () => {
    const later = SITE_NAV_ALL.filter((i) => !i.built).map((i) => i.href);
    expect(later).toEqual(["/support", "/transparency"]);
    expect(siteNavItems().some((i) => later.includes(i.href))).toBe(false);
  });
});
