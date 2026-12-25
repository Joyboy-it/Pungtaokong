import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import robots from "@/app/robots";
import sitemap, { sitemapPaths } from "@/app/sitemap";

describe("site seo", () => {
  it("the sitemap lists public pages only, never /login or /app", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.length).toBeGreaterThan(5);
    expect(urls.some((u) => u.endsWith("/donate"))).toBe(true);
    expect(urls.some((u) => /\/login|\/app/.test(u))).toBe(false);
  });

  it("the sitemap lists published projects, news, albums, books and products by slug, and the full-list pages", () => {
    const paths = sitemapPaths({ projects: ["p1"], news: ["n1"], albums: ["a1"], books: ["b1"], products: ["pr1"] });
    expect(paths).toContain("/projects/p1");
    expect(paths).toContain("/news/n1");
    expect(paths).toContain("/albums/a1");
    expect(paths).toContain("/books/b1");
    expect(paths).toContain("/products/pr1");
    expect(paths).toContain("/albums");
    expect(paths).toContain("/books");
    expect(paths).toContain("/products");
    for (const path of ["/stories", "/sponsors"]) expect(paths).toContain(path);
  });

  it("robots blocks /login, /app and /api and points at the sitemap", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rules.disallow).toEqual(["/login", "/app/", "/api/"]);
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
