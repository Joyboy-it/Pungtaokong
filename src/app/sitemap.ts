import type { MetadataRoute } from "next";
import { getSlugs } from "./(public)/(site)/site-data";
import { DONATE_HREF, PRIVACY_HREF, siteNavItems } from "./(public)/(site)/site-nav";
import { siteUrl } from "./site-url";

/** หน้ารายการเต็มของแถวเลื่อนบนหน้าแรก (ไม่อยู่ในเมนูหลัก) */
const LIST_PAGES = ["/stories", "/sponsors"];

/** เฉพาะหน้าสาธารณะที่มีจริง ไม่รวม /login และ /app โครงการ ข่าว อัลบั้ม หนังสือ และสินค้านับเฉพาะที่เผยแพร่แล้ว */
export function sitemapPaths(
  slugs: { projects: string[]; news: string[]; albums?: string[]; books: string[]; products?: string[] } = {
    projects: [],
    news: [],
    albums: [],
    books: [],
    products: [],
  },
): string[] {
  return [
    "/",
    ...siteNavItems().map((item) => item.href),
    DONATE_HREF,
    PRIVACY_HREF,
    ...LIST_PAGES,
    ...slugs.projects.map((slug) => `/projects/${slug}`),
    ...slugs.news.map((slug) => `/news/${slug}`),
    ...(slugs.albums ?? []).map((slug) => `/albums/${slug}`),
    ...slugs.books.map((slug) => `/books/${slug}`),
    ...(slugs.products ?? []).map((slug) => `/products/${slug}`),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  return sitemapPaths(await getSlugs()).map((path) => ({ url: `${base}${path === "/" ? "" : path}` }));
}