import { vi } from "vitest";
import { resolveConfig } from "@/app/(public)/(site)/config";
import type { HomeData } from "@/app/(public)/(site)/site-data";
import type {
  PublicAnnouncement,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "@/modules/site-content";

export const page = <T,>(items: T[], total = items.length): PublicPage<T> => ({ items, total, page: 1, pageSize: 12 });

export const PROJECTS: PublicProject[] = [
  { slug: "p1", title: "ทุนการศึกษาเด็กในชุมชน", summary: "สนับสนุนค่าเล่าเรียน", body: ["ย่อหน้าแรก", "ย่อหน้าสอง"], progress: 60, state: "ongoing", coverMediaId: null },
  { slug: "p2", title: "ดูแลผู้สูงอายุติดบ้าน", summary: "ออกเยี่ยมบ้าน", body: ["รายละเอียด"], progress: 35, state: "ongoing", coverMediaId: "11111111-1111-4111-8111-111111111111" },
  { slug: "p3", title: "ช่วยเหลือผู้ประสบภัย", summary: "ถุงยังชีพ", body: ["รายละเอียด"], progress: 100, state: "done", coverMediaId: null },
];

export const NEWS: PublicNews[] = [
  { slug: "n1", title: "วันอาสาสมัครประจำปี", date: "2026-11-20", summary: "เปิดรับอาสาสมัคร", body: ["เนื้อข่าว"], coverMediaId: null },
  { slug: "n2", title: "มอบทุนการศึกษารอบที่ 2", date: "2026-11-12", summary: "มอบทุนต่อเนื่อง", body: ["เนื้อข่าว"], coverMediaId: null },
];

export const ANNOUNCEMENTS: PublicAnnouncement[] = [
  { id: "a1", title: "ปลูกป่าชุมชน", category: "กิจกรรม", details: "วันเสาร์นี้ เวลา 8:00", contact: "081-000-0000", imageMediaId: null, date: "2026-11-27" },
];

export const TESTIMONIALS: PublicTestimonial[] = [{ id: "t1", quote: "ได้ทุนเรียนต่อ ทำให้ตั้งใจเรียนเต็มที่", who: "นักเรียนผู้รับทุน" }];

export const SPONSORS: PublicSponsor[] = [
  { id: "s1", name: "บริษัท ก จำกัด", linkUrl: "https://example.org", logoMediaId: null },
  { id: "s2", name: "ห้างร้าน ข", linkUrl: null, logoMediaId: "22222222-2222-4222-8222-222222222222" },
];

export const FULL_HOME: HomeData = {
  projects: page(PROJECTS),
  news: page(NEWS),
  announcements: page(ANNOUNCEMENTS),
  testimonials: page(TESTIMONIALS),
  sponsors: page(SPONSORS),
};

export const EMPTY_HOME: HomeData = {
  projects: page([]),
  news: page([]),
  announcements: page([]),
  testimonials: page([]),
  sponsors: page([]),
};

/** ตัวแทนของ site-data สำหรับเทสต์หน้าเว็บ: ค่าตั้งใช้ข้อความตัวอย่างสำรอง ที่เหลือใช้ข้อมูลตัวอย่างข้างบน */
export function siteDataMock() {
  return {
    getConfig: vi.fn(async () => resolveConfig({})),
    getHome: vi.fn(async () => FULL_HOME),
    getProjectsPage: vi.fn(async () => page(PROJECTS)),
    getNewsPage: vi.fn(async () => page(NEWS)),
    getAnnouncementsPage: vi.fn(async () => page(ANNOUNCEMENTS)),
    getTestimonialsPage: vi.fn(async () => page(TESTIMONIALS)),
    getSponsorsPage: vi.fn(async () => page(SPONSORS)),
    getProject: vi.fn(async (slug: string) => PROJECTS.find((p) => p.slug === slug) ?? null),
    getNews: vi.fn(async (slug: string) => NEWS.find((n) => n.slug === slug) ?? null),
    getSlugs: vi.fn(async () => ({ projects: PROJECTS.map((p) => p.slug), news: NEWS.map((n) => n.slug) })),
  };
}
