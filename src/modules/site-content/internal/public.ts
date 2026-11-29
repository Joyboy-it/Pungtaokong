import { prisma } from "@/lib/db";

// อ่านเนื้อหาที่เผยแพร่แล้วสำหรับหน้าเว็บสาธารณะ ไม่ต้องล็อกอิน ทุกฟังก์ชันกรอง status = published เสมอ
// ผู้สนับสนุนและประกาศกรองช่วงเวลาแสดงด้วย และไม่คืนฟิลด์ภายใน (ผู้เขียน ผู้เผยแพร่ บันทึกความยินยอม)

export const RAIL_LIMIT = 12;
export const PUBLIC_PAGE_SIZE = 12;

export type PublicPage<T> = { items: T[]; total: number; page: number; pageSize: number };

export type PublicProject = {
  slug: string;
  title: string;
  summary: string;
  body: string[];
  progress: number;
  state: "ongoing" | "done";
  coverMediaId: string | null;
};

export type PublicNews = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  summary: string;
  body: string[];
  coverMediaId: string | null;
};

export type PublicTestimonial = { id: string; quote: string; who: string };
export type PublicSponsor = { id: string; name: string; linkUrl: string | null; logoMediaId: string | null };
export type PublicAnnouncement = {
  id: string;
  title: string;
  category: string;
  details: string;
  contact: string | null;
  imageMediaId: string | null;
  /** YYYY-MM-DD วันที่เผยแพร่ตามเวลาไทย */
  date: string;
};

const paragraphs = (body: string): string[] =>
  body
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

const bangkokDay = (value: Date | null): string =>
  new Date((value ?? new Date()).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

const clampPage = (page: number | undefined) => Math.max(1, Math.floor(page ?? 1));

/** เงื่อนไข "อยู่ในช่วงเวลาแสดง ณ ตอนนี้" */
const inWindow = (now: Date) => ({
  AND: [
    { OR: [{ showFrom: null }, { showFrom: { lte: now } }] },
    { OR: [{ showUntil: null }, { showUntil: { gte: now } }] },
  ],
});

const toProject = (row: {
  slug: string;
  title: string;
  summary: string;
  body: string;
  progress: number;
  projectState: string;
  coverMediaId: string | null;
}): PublicProject => ({
  slug: row.slug,
  title: row.title,
  summary: row.summary,
  body: paragraphs(row.body),
  progress: row.progress,
  state: row.projectState === "done" ? "done" : "ongoing",
  coverMediaId: row.coverMediaId,
});

export async function listProjects(o: { page?: number; pageSize?: number; featuredOnly?: boolean } = {}): Promise<PublicPage<PublicProject>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published", ...(o.featuredOnly ? { featured: true } : {}) };
  const [rows, total] = await Promise.all([
    prisma.siteProject.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteProject.count({ where }),
  ]);
  return { items: rows.map(toProject), total, page, pageSize };
}

export async function getProjectBySlug(slug: string): Promise<PublicProject | null> {
  const row = await prisma.siteProject.findFirst({ where: { slug, status: "published" } });
  return row ? toProject(row) : null;
}

const toNews = (row: {
  slug: string;
  title: string;
  newsDate: Date;
  summary: string;
  body: string;
  coverMediaId: string | null;
}): PublicNews => ({
  slug: row.slug,
  title: row.title,
  date: row.newsDate.toISOString().slice(0, 10),
  summary: row.summary,
  body: paragraphs(row.body),
  coverMediaId: row.coverMediaId,
});

export async function listNews(o: { page?: number; pageSize?: number } = {}): Promise<PublicPage<PublicNews>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published" };
  const [rows, total] = await Promise.all([
    prisma.siteNews.findMany({
      where,
      orderBy: [{ newsDate: "desc" }, { sortOrder: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteNews.count({ where }),
  ]);
  return { items: rows.map(toNews), total, page, pageSize };
}

export async function getNewsBySlug(slug: string): Promise<PublicNews | null> {
  const row = await prisma.siteNews.findFirst({ where: { slug, status: "published" } });
  return row ? toNews(row) : null;
}

export async function listTestimonials(o: { page?: number; pageSize?: number } = {}): Promise<PublicPage<PublicTestimonial>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published" };
  const [rows, total] = await Promise.all([
    prisma.siteTestimonial.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteTestimonial.count({ where }),
  ]);
  return { items: rows.map((r) => ({ id: r.id, quote: r.quote, who: r.who })), total, page, pageSize };
}

export async function listSponsors(o: { page?: number; pageSize?: number } = {}): Promise<PublicPage<PublicSponsor>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published", ...inWindow(new Date()) };
  const [rows, total] = await Promise.all([
    prisma.siteSponsor.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteSponsor.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({ id: r.id, name: r.name, linkUrl: r.linkUrl, logoMediaId: r.logoMediaId })),
    total,
    page,
    pageSize,
  };
}

export async function listAnnouncements(o: { page?: number; pageSize?: number } = {}): Promise<PublicPage<PublicAnnouncement>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published", ...inWindow(new Date()) };
  const [rows, total] = await Promise.all([
    prisma.siteAnnouncement.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteAnnouncement.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      details: r.details,
      contact: r.contact,
      imageMediaId: r.imageMediaId,
      date: bangkokDay(r.publishedAt),
    })),
    total,
    page,
    pageSize,
  };
}

/** สลักของโครงการและข่าวที่เผยแพร่แล้วทั้งหมด (ใช้ทำแผนผังเว็บ) */
export async function listPublishedSlugs(): Promise<{ projects: string[]; news: string[] }> {
  const [projects, news] = await Promise.all([
    prisma.siteProject.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { publishedAt: "desc" } }),
    prisma.siteNews.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { newsDate: "desc" } }),
  ]);
  return { projects: projects.map((p) => p.slug), news: news.map((n) => n.slug) };
}