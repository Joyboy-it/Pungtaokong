import { unstable_cache } from "next/cache";
import { SITE_CACHE_TAG } from "@/app/site-cache";
import { RAIL_LIMIT, siteContent } from "@/modules/site-content";
import type {
  AlbumFilters,
  PublicAlbum,
  PublicAlbumCard,
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProduct,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";
import { resolveConfig } from "./config";
import type { SiteConfig } from "./config";

// ทางเข้าเดียวที่หน้าเว็บสาธารณะใช้อ่านเนื้อหา: แคชด้วยแท็กเดียว (SITE_CACHE_TAG) ล้างทันทีเมื่อมีการเผยแพร่ เลิกแสดง หรือแก้เนื้อหา
// และมีอายุสูงสุด 1 ชั่วโมง เพื่อให้ผู้สนับสนุนที่หมดช่วงเวลาแสดงหายไปเอง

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

/** จำนวนอัลบั้มกิจกรรมล่าสุดบนหน้าแรก */
const HOME_ALBUM_COUNT = 3;
/** จำนวนหนังสือล่าสุดบนหน้าแรก */
const HOME_BOOK_COUNT = 3;
/** จำนวนสินค้าใหม่บนหน้าแรก */
const HOME_PRODUCT_COUNT = 4;
/** ชุดผู้สนับสนุนที่หน้าแรกสุ่มได้ สูงสุดเท่านี้ เรียงคงที่ตอนอ่านเพื่อให้แคชเก็บชุดเดิม */
const HOME_SPONSOR_POOL = 100;

const emptyPage = <T>(): PublicPage<T> => ({ items: [], total: 0, page: 1, pageSize: RAIL_LIMIT });

export type HomeData = {
  projects: PublicPage<PublicProject>;
  news: PublicPage<PublicNews>;
  albums: PublicPage<PublicAlbumCard>;
  testimonials: PublicPage<PublicTestimonial>;
  sponsors: PublicPage<PublicSponsor>;
  books: PublicPage<PublicBookCard>;
  newProducts: PublicPage<PublicProduct>;
};

// ชื่อคีย์แคชไม่ผูกกับโค้ด รายการเก่าที่ค้างในดิสก์ (.next/cache) อยู่ได้ถึง 1 ชั่วโมงแม้เปลี่ยนโค้ดแล้ว
// เมื่อรูปร่างของ SiteConfig เปลี่ยน ให้เพิ่มเลขท้ายชื่อนี้ ไม่เช่นนั้นหน้าเว็บจะได้ค่าเก่าที่ขาดช่องใหม่
// (เช่น แถบประกาศไม่มี href ทำให้ <Link> ล้ม): v2 = เพิ่ม href/showUntil ของแถบประกาศและข้อความปุ่ม Hero, v3 = เพิ่มฟีด Facebook, v4 = เพิ่มแผนที่ในข้อมูลติดต่อ, v5 = เพิ่มข้อมูลมูลนิธิ (ชื่อ โลโก้), v6 = เพิ่มภาพพื้นหลังโซนโครงการ ข่าว และวารสาร, v7 = หน้าเกี่ยวกับเราใช้รูปใบอนุญาตและโฉนดแทนข้อความเลขทะเบียน, v8 = หน้าเกี่ยวกับเราแบบ 5 ส่วน (ไทม์ไลน์ คณะกรรมการ ทำเนียบ และเอกสารหลายใบ), v9 = รายชื่อคณะกรรมการและทำเนียบชุดใหม่
// ข้อมูลหน้าแรก (getHome): home-v2 = เพิ่มส่วนหนังสือ (books), home-v3 = ผู้สนับสนุนสูงสุด 100 รายเพื่อสุ่มบนหน้าแรก, home-v5 = เพิ่มส่วนสินค้าใหม่ (newProducts), home-v6 = เพิ่มส่วนอัลบั้มกิจกรรม (albums), home-v7 = เพิ่มภาพตัวอย่าง previewMediaIds สำหรับโชว์เคสอัลบั้มหน้าแรก, home-v8 = ขยายภาพตัวอย่างสูงสุด 12 ภาพเพื่อสลับตำแหน่งบนหน้าแรก เหตุผลเดียวกับด้านบน
export const getConfig = safeCached("config-v9", async (): Promise<SiteConfig> => resolveConfig(await siteContent.getPublicSettings()), resolveConfig({}));

export const getHome = safeCached<[], HomeData>(
  "home-v8",
  async (): Promise<HomeData> => {
    const o = { pageSize: RAIL_LIMIT };
    const [projects, news, albums, testimonials, sponsors, books, newProducts] = await Promise.all([
      siteContent.listProjects({ ...o, featuredOnly: true }),
      siteContent.listNews(o),
      siteContent.listAlbums({ pageSize: HOME_ALBUM_COUNT, featuredFirst: true }),
      siteContent.listTestimonials(o),
      siteContent.listSponsors({ pageSize: HOME_SPONSOR_POOL }),
      siteContent.listBooks({ pageSize: HOME_BOOK_COUNT }),
      siteContent.listProducts({ pageSize: HOME_PRODUCT_COUNT, newOnly: true }),
    ]);
    return { projects, news, albums, testimonials, sponsors, books, newProducts };
  },
  {
    projects: emptyPage(),
    news: emptyPage(),
    albums: emptyPage(),
    testimonials: emptyPage(),
    sponsors: emptyPage(),
    books: emptyPage(),
    newProducts: emptyPage(),
  },
);

export const getProjectsPage = safeCached("projects", (page: number) => siteContent.listProjects({ page }), emptyPage<PublicProject>());
export const getNewsPage = safeCached("news", (page: number) => siteContent.listNews({ page }), emptyPage<PublicNews>());
export const getAlbumsPage = safeCached(
  "albums",
  (page: number, filter: { year?: number; category?: string } = {}) =>
    siteContent.listAlbums({ page, year: filter.year, category: filter.category }),
  emptyPage<PublicAlbumCard>(),
);
export const getAlbumFilters = safeCached<[], AlbumFilters>("album-filters", () => siteContent.listAlbumFilters(), {
  years: [],
  categories: [],
});
export const getTestimonialsPage = safeCached("testimonials", (page: number) => siteContent.listTestimonials({ page }), emptyPage<PublicTestimonial>());
export const getSponsorsPage = safeCached("sponsors", (page: number) => siteContent.listSponsors({ page }), emptyPage<PublicSponsor>());

export const getBooksPage = safeCached("books", (page: number) => siteContent.listBooks({ page }), emptyPage<PublicBookCard>());
export const getProductsPage = safeCached(
  "products",
  (page: number, filter: { newOnly?: boolean; category?: string } = {}) =>
    siteContent.listProducts({ page, newOnly: filter.newOnly, category: filter.category }),
  emptyPage<PublicProduct>(),
);
export const getProductCategories = safeCached("product-categories", () => siteContent.listProductCategories(), [] as string[]);

export const getProject = strictCached("project-v2", (slug: string) => siteContent.getProjectBySlug(slug));
export const getNews = strictCached("news-item-v2", (slug: string) => siteContent.getNewsBySlug(slug));
export const getAlbum = strictCached("album-item", (slug: string): Promise<PublicAlbum | null> => siteContent.getAlbumBySlug(slug));
export const getBook = strictCached("book-item", (slug: string) => siteContent.getBookBySlug(slug));
export const getProduct = strictCached("product-item", (slug: string) => siteContent.getProductBySlug(slug));

export const getSlugs = safeCached("slugs-v3", () => siteContent.listPublishedSlugs(), {
  projects: [] as string[],
  news: [] as string[],
  albums: [] as string[],
  books: [] as string[],
  products: [] as string[],
});
