import { vi } from "vitest";
import { resolveConfig } from "@/app/(public)/(site)/config";
import type { HomeData } from "@/app/(public)/(site)/site-data";
import type {
  PublicBook,
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProduct,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";

export const page = <T,>(items: T[], total = items.length): PublicPage<T> => ({ items, total, page: 1, pageSize: 12 });

export const PROJECTS: PublicProject[] = [
  { slug: "p1", title: "ทุนการศึกษาเด็กในชุมชน", summary: "สนับสนุนค่าเล่าเรียน", body: ["ย่อหน้าแรก", "ย่อหน้าสอง"], progress: 60, state: "ongoing", coverMediaId: null, galleryMediaIds: [] },
  { slug: "p2", title: "ดูแลผู้สูงอายุติดบ้าน", summary: "ออกเยี่ยมบ้าน", body: ["รายละเอียด"], progress: 35, state: "ongoing", coverMediaId: "11111111-1111-4111-8111-111111111111", galleryMediaIds: [] },
  { slug: "p3", title: "ช่วยเหลือผู้ประสบภัย", summary: "ถุงยังชีพ", body: ["รายละเอียด"], progress: 100, state: "done", coverMediaId: null, galleryMediaIds: [] },
];

export const NEWS: PublicNews[] = [
  { slug: "n1", title: "วันอาสาสมัครประจำปี", date: "2026-11-20", summary: "เปิดรับอาสาสมัคร", body: ["เนื้อข่าว"], coverMediaId: null, galleryMediaIds: [] },
  { slug: "n2", title: "มอบทุนการศึกษารอบที่ 2", date: "2026-11-12", summary: "มอบทุนต่อเนื่อง", body: ["เนื้อข่าว"], coverMediaId: null, galleryMediaIds: [] },
];

export const TESTIMONIALS: PublicTestimonial[] = [{ id: "t1", quote: "ได้ทุนเรียนต่อ ทำให้ตั้งใจเรียนเต็มที่", who: "นักเรียนผู้รับทุน" }];

export const SPONSORS: PublicSponsor[] = [
  { id: "s1", name: "บริษัท ก จำกัด", linkUrl: "https://example.org", logoMediaId: null },
  { id: "s2", name: "ห้างร้าน ข", linkUrl: null, logoMediaId: "22222222-2222-4222-8222-222222222222" },
];

const MEDIA = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const BOOKS: PublicBook[] = [
  {
    slug: "b1",
    title: "วารสารมูลนิธิ ฉบับปีใหม่",
    date: "2026-01-05",
    summary: "รวมกิจกรรมตลอดปี",
    pageMediaIds: [1, 2, 3, 4].map(MEDIA),
    thumbMediaIds: [11, 12, 13, 14].map(MEDIA),
    pageWidth: 800,
    pageHeight: 1131,
  },
];

export const BOOK_CARDS: PublicBookCard[] = BOOKS.map((b) => ({
  slug: b.slug,
  title: b.title,
  date: b.date,
  summary: b.summary,
  coverMediaId: b.thumbMediaIds[0]!,
  pageCount: b.pageMediaIds.length,
}));

export const PRODUCTS: PublicProduct[] = [
  {
    slug: "pr1",
    title: "แก้วเก็บอุณหภูมิ",
    sku: "SJ-001",
    category: "ของที่ระลึก",
    price: "350.00",
    summary: "แก้วสแตนเลสลายมูลนิธิ",
    body: ["ขนาด 20 ออนซ์", "รายได้สมทบทุนมูลนิธิ"],
    availability: "in_stock",
    isNew: true,
    coverMediaId: MEDIA(21),
    galleryMediaIds: [MEDIA(21), MEDIA(22)],
  },
  {
    slug: "pr2",
    title: "ถุงผ้าแคนวาส",
    sku: null,
    category: "กระเป๋า",
    price: "250.00",
    summary: "ถุงผ้าหนาพกพาสะดวก",
    body: ["เนื้อผ้าแคนวาสอย่างดี"],
    availability: "out_of_stock",
    isNew: false,
    coverMediaId: null,
    galleryMediaIds: [],
  },
];

export const FULL_HOME: HomeData = {
  projects: page(PROJECTS),
  news: page(NEWS),
  testimonials: page(TESTIMONIALS),
  sponsors: page(SPONSORS),
  books: page(BOOK_CARDS),
  newProducts: page(PRODUCTS.filter((p) => p.isNew)),
};

export const EMPTY_HOME: HomeData = {
  projects: page([]),
  news: page([]),
  testimonials: page([]),
  sponsors: page([]),
  books: page([]),
  newProducts: page([]),
};

/** ตัวแทนของ site-data สำหรับเทสต์หน้าเว็บ: ค่าตั้งใช้ข้อความตัวอย่างสำรอง ที่เหลือใช้ข้อมูลตัวอย่างข้างบน */
export function siteDataMock() {
  return {
    getConfig: vi.fn(async () => resolveConfig({})),
    getHome: vi.fn(async () => FULL_HOME),
    getProjectsPage: vi.fn(async () => page(PROJECTS)),
    getNewsPage: vi.fn(async () => page(NEWS)),
    getTestimonialsPage: vi.fn(async () => page(TESTIMONIALS)),
    getSponsorsPage: vi.fn(async () => page(SPONSORS)),
    getBooksPage: vi.fn(async () => page(BOOK_CARDS)),
    getProductsPage: vi.fn(async (_page: number, filter: { newOnly?: boolean; category?: string } = {}) => {
      const filtered = PRODUCTS.filter((p) => {
        if (filter.newOnly && !p.isNew) return false;
        if (filter.category && p.category !== filter.category) return false;
        return true;
      });
      return page(filtered);
    }),
    getProductCategories: vi.fn(async () => ["กระเป๋า", "ของที่ระลึก"]),
    getProject: vi.fn(async (slug: string) => PROJECTS.find((p) => p.slug === slug) ?? null),
    getNews: vi.fn(async (slug: string) => NEWS.find((n) => n.slug === slug) ?? null),
    getBook: vi.fn(async (slug: string) => BOOKS.find((b) => b.slug === slug) ?? null),
    getProduct: vi.fn(async (slug: string) => PRODUCTS.find((p) => p.slug === slug) ?? null),
    getSlugs: vi.fn(async () => ({
      projects: PROJECTS.map((p) => p.slug),
      news: NEWS.map((n) => n.slug),
      books: BOOKS.map((b) => b.slug),
      products: PRODUCTS.map((p) => p.slug),
    })),
  };
}
