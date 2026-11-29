import { unstable_cache } from "next/cache";
import { SITE_CACHE_TAG } from "@/app/site-cache";
import { RAIL_LIMIT, siteContent } from "@/modules/site-content";
import type {
  PublicAnnouncement,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import { resolveConfig } from "./config";
import type { SiteConfig } from "./config";

// ทางเข้าเดียวที่หน้าเว็บสาธารณะใช้อ่านเนื้อหา: แคชด้วยแท็กเดียว (SITE_CACHE_TAG) ล้างทันทีเมื่อมีการเผยแพร่ เลิกแสดง หรือแก้เนื้อหา
// และมีอายุสูงสุด 1 ชั่วโมง เพื่อให้ผู้สนับสนุนและประกาศที่หมดช่วงเวลาแสดงหายไปเอง

const REVALIDATE_SECONDS = 3600;

/** อ่านผ่านแคช ถ้าอ่านไม่สำเร็จ (เช่น ฐานข้อมูลล่ม) คืนค่าว่างให้หน้ายังเปิดได้ โดยไม่เก็บผลที่ล้มเหลวลงแคช */
function safeCached<A extends unknown[], T>(name: string, read: (...args: A) => Promise<T>, empty: T) {
  const cached = unstable_cache(read, ["site-data", name], { tags: [SITE_CACHE_TAG], revalidate: REVALIDATE_SECONDS });
  return async (...args: A): Promise<T> => {
    try {
      return await cached(...args);
    } catch (error) {
      console.error(`site data "${name}" failed:`, error instanceof Error ? error.name : "unknown error");
      return empty;
    }
  };
}

/** หน้ารายละเอียด: ล้มเหลวให้แสดงหน้าผิดพลาด ไม่ใช่ 404 เพื่อไม่ให้ดูเหมือนเนื้อหาถูกลบ */
function strictCached<A extends unknown[], T>(name: string, read: (...args: A) => Promise<T>) {
  return unstable_cache(read, ["site-data", name], { tags: [SITE_CACHE_TAG], revalidate: REVALIDATE_SECONDS });
}

const emptyPage = <T>(): PublicPage<T> => ({ items: [], total: 0, page: 1, pageSize: RAIL_LIMIT });

export type HomeData = {
  projects: PublicPage<PublicProject>;
  news: PublicPage<PublicNews>;
  announcements: PublicPage<PublicAnnouncement>;
  testimonials: PublicPage<PublicTestimonial>;
  sponsors: PublicPage<PublicSponsor>;
};

export const getConfig = safeCached("config", async (): Promise<SiteConfig> => resolveConfig(await siteContent.getPublicSettings()), resolveConfig({}));

export const getHome = safeCached<[], HomeData>(
  "home",
  async (): Promise<HomeData> => {
    const o = { pageSize: RAIL_LIMIT };
    const [projects, news, announcements, testimonials, sponsors] = await Promise.all([
      siteContent.listProjects({ ...o, featuredOnly: true }),
      siteContent.listNews(o),
      siteContent.listAnnouncements(o),
      siteContent.listTestimonials(o),
      siteContent.listSponsors(o),
    ]);
    return { projects, news, announcements, testimonials, sponsors };
  },
  { projects: emptyPage(), news: emptyPage(), announcements: emptyPage(), testimonials: emptyPage(), sponsors: emptyPage() },
);

export const getProjectsPage = safeCached("projects", (page: number) => siteContent.listProjects({ page }), emptyPage<PublicProject>());
export const getNewsPage = safeCached("news", (page: number) => siteContent.listNews({ page }), emptyPage<PublicNews>());
export const getAnnouncementsPage = safeCached("announcements", (page: number) => siteContent.listAnnouncements({ page }), emptyPage<PublicAnnouncement>());
export const getTestimonialsPage = safeCached("testimonials", (page: number) => siteContent.listTestimonials({ page }), emptyPage<PublicTestimonial>());
export const getSponsorsPage = safeCached("sponsors", (page: number) => siteContent.listSponsors({ page }), emptyPage<PublicSponsor>());

export const getProject = strictCached("project", (slug: string) => siteContent.getProjectBySlug(slug));
export const getNews = strictCached("news-item", (slug: string) => siteContent.getNewsBySlug(slug));

export const getSlugs = safeCached("slugs", () => siteContent.listPublishedSlugs(), { projects: [] as string[], news: [] as string[] });
