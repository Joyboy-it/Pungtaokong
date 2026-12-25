import { prisma } from "@/lib/db";
import { albumSelectableMediaIds, countAlbumMedia, readStoredAlbumItems } from "../albums";
import type { AlbumItem } from "../albums";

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
  galleryMediaIds: string[];
};

export type PublicNews = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  summary: string;
  body: string[];
  coverMediaId: string | null;
  galleryMediaIds: string[];
};

export type PublicBook = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  summary: string;
  /** ภาพเต็มของแต่ละหน้า ตามลำดับหน้า */
  pageMediaIds: string[];
  /** ภาพย่อของแต่ละหน้า (จำนวนเท่ากับหน้าเต็ม) */
  thumbMediaIds: string[];
  /** ขนาดภาพหน้าแรก ใช้คงสัดส่วน */
  pageWidth: number;
  pageHeight: number;
};

/** รายการหนังสือไม่ส่งรายการหน้าทั้งหมด (อาจหลายร้อยหน้า) ส่งเฉพาะภาพปกและจำนวนหน้า */
export type PublicBookCard = {
  slug: string;
  title: string;
  date: string;
  summary: string;
  coverMediaId: string;
  pageCount: number;
};

export type PublicTestimonial = { id: string; quote: string; who: string };
export type PublicSponsor = { id: string; name: string; linkUrl: string | null; logoMediaId: string | null };

export type PublicProduct = {
  slug: string;
  title: string;
  sku: string | null;
  category: string | null;
  /** ราคาหน่วยบาท เก็บเป็นข้อความทศนิยม 2 ตำแหน่ง (ไม่แปลงเป็น float) */
  price: string;
  summary: string;
  body: string[];
  availability: "in_stock" | "out_of_stock";
  isNew: boolean;
  coverMediaId: string | null;
  galleryMediaIds: string[];
};

export type PublicAlbumCard = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  category: string | null;
  location: string | null;
  summary: string;
  coverMediaId: string | null;
  /** ภาพตัวอย่างสูงสุด 4 ใบ (เริ่มด้วยภาพปก ตามด้วยภาพเด่น/ภาพถัดไปในอัลบั้ม) สำหรับโชว์เคสหน้าแรก */
  previewMediaIds: string[];
  photoCount: number;
  videoCount: number;
  featured: boolean;
};

export type PublicAlbum = PublicAlbumCard & {
  body: string[];
  items: AlbumItem[];
};

export type AlbumFilters = {
  /** ปี ค.ศ. ที่มีอัลบั้มเผยแพร่แล้ว เรียงจากใหม่ไปเก่า */
  years: number[];
  /** หมวดกิจกรรมที่มีอัลบั้มเผยแพร่แล้ว เรียงตามตัวอักษรไทย */
  categories: string[];
};
const paragraphs = (body: string): string[] =>
  body
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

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
  galleryMediaIds: string[];
}): PublicProject => ({
  slug: row.slug,
  title: row.title,
  summary: row.summary,
  body: paragraphs(row.body),
  progress: row.progress,
  state: row.projectState === "done" ? "done" : "ongoing",
  coverMediaId: row.coverMediaId,
  galleryMediaIds: row.galleryMediaIds ?? [],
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
  galleryMediaIds: string[];
}): PublicNews => ({
  slug: row.slug,
  title: row.title,
  date: row.newsDate.toISOString().slice(0, 10),
  summary: row.summary,
  body: paragraphs(row.body),
  coverMediaId: row.coverMediaId,
  galleryMediaIds: row.galleryMediaIds ?? [],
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

const toBook = (row: {
  slug: string;
  title: string;
  issueDate: Date;
  summary: string;
  pageMediaIds: string[];
  thumbMediaIds: string[];
  pageWidth: number;
  pageHeight: number;
}): PublicBook => ({
  slug: row.slug,
  title: row.title,
  date: row.issueDate.toISOString().slice(0, 10),
  summary: row.summary,
  pageMediaIds: row.pageMediaIds,
  thumbMediaIds: row.thumbMediaIds,
  pageWidth: row.pageWidth,
  pageHeight: row.pageHeight,
});

export async function listBooks(o: { page?: number; pageSize?: number } = {}): Promise<PublicPage<PublicBookCard>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const where = { status: "published" };
  const [rows, total] = await Promise.all([
    prisma.siteBook.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { issueDate: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteBook.count({ where }),
  ]);
  return {
    items: rows.map((row) => ({
      slug: row.slug,
      title: row.title,
      date: row.issueDate.toISOString().slice(0, 10),
      summary: row.summary,
      coverMediaId: row.thumbMediaIds[0],
      pageCount: row.pageMediaIds.length,
    })),
    total,
    page,
    pageSize,
  };
}

export async function getBookBySlug(slug: string): Promise<PublicBook | null> {
  const row = await prisma.siteBook.findFirst({ where: { slug, status: "published" } });
  return row ? toBook(row) : null;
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

const toProduct = (row: {
  slug: string;
  title: string;
  sku: string | null;
  category: string | null;
  price: { toFixed(digits: number): string };
  summary: string;
  body: string;
  availability: string;
  isNew: boolean;
  coverMediaId: string | null;
  galleryMediaIds: string[];
}): PublicProduct => ({
  slug: row.slug,
  title: row.title,
  sku: row.sku,
  category: row.category,
  price: row.price.toFixed(2),
  summary: row.summary,
  body: paragraphs(row.body),
  availability: row.availability === "out_of_stock" ? "out_of_stock" : "in_stock",
  isNew: row.isNew,
  coverMediaId: row.coverMediaId,
  galleryMediaIds: row.galleryMediaIds ?? [],
});

export async function listProducts(
  o: { page?: number; pageSize?: number; newOnly?: boolean; category?: string } = {},
): Promise<PublicPage<PublicProduct>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const category = o.category?.trim();
  const where = {
    status: "published",
    ...(o.newOnly ? { isNew: true } : {}),
    ...(category ? { category } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.siteProduct.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteProduct.count({ where }),
  ]);
  return { items: rows.map(toProduct), total, page, pageSize };
}

/** รายชื่อหมวดหมู่สินค้าทั้งหมดจากรายการที่เผยแพร่แล้ว เรียงตามตัวอักษรไทย */
export async function listProductCategories(): Promise<string[]> {
  const rows = await prisma.siteProduct.findMany({
    where: { status: "published", category: { not: null } },
    distinct: ["category"],
    select: { category: true },
  });
  return rows
    .map((r) => r.category?.trim() ?? "")
    .filter((c) => c.length > 0)
    .sort((a, b) => a.localeCompare(b, "th"));
}

export async function getProductBySlug(slug: string): Promise<PublicProduct | null> {
  const row = await prisma.siteProduct.findFirst({ where: { slug, status: "published" } });
  return row ? toProduct(row) : null;
}

const toAlbumCard = (row: {
  slug: string;
  title: string;
  eventDate: Date;
  category: string | null;
  location: string | null;
  summary: string;
  coverMediaId: string | null;
  items: unknown;
  featured: boolean;
}): { card: PublicAlbumCard; items: AlbumItem[] } => {
  const items = readStoredAlbumItems(row.items);
  const { photoCount, videoCount } = countAlbumMedia(items);
  const selectable = albumSelectableMediaIds(items);
  const coverMediaId = row.coverMediaId ?? selectable[0] ?? null;
  const previewSet = new Set<string>();
  if (coverMediaId) previewSet.add(coverMediaId);
  for (const item of items) {
    if (!item.featured) continue;
    const id = item.kind === "image" ? item.mediaId : item.posterMediaId;
    if (id) previewSet.add(id);
    if (previewSet.size >= 12) break;
  }
  for (const id of selectable) {
    previewSet.add(id);
    if (previewSet.size >= 12) break;
  }
  return {
    items,
    card: {
      slug: row.slug,
      title: row.title,
      date: row.eventDate.toISOString().slice(0, 10),
      category: row.category,
      location: row.location,
      summary: row.summary,
      coverMediaId,
      previewMediaIds: Array.from(previewSet),
      photoCount,
      videoCount,
      featured: row.featured,
    },
  };
};

export async function listAlbums(
  o: { page?: number; pageSize?: number; year?: number; category?: string; featuredFirst?: boolean } = {},
): Promise<PublicPage<PublicAlbumCard>> {
  const page = clampPage(o.page);
  const pageSize = o.pageSize ?? PUBLIC_PAGE_SIZE;
  const category = o.category?.trim();
  const year = typeof o.year === "number" && Number.isInteger(o.year) && o.year >= 1900 && o.year <= 2500 ? o.year : undefined;
  const where = {
    status: "published",
    ...(category ? { category } : {}),
    ...(year
      ? {
          eventDate: {
            gte: new Date(Date.UTC(year, 0, 1)),
            lt: new Date(Date.UTC(year + 1, 0, 1)),
          },
        }
      : {}),
  };
  const orderBy = o.featuredFirst
    ? ([{ featured: "desc" }, { sortOrder: "asc" }, { eventDate: "desc" }] as const)
    : ([{ eventDate: "desc" }, { sortOrder: "asc" }] as const);
  const [rows, total] = await Promise.all([
    prisma.siteAlbum.findMany({
      where,
      orderBy: [...orderBy],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.siteAlbum.count({ where }),
  ]);
  return {
    items: rows.map((row) => toAlbumCard(row).card),
    total,
    page,
    pageSize,
  };
}

/** ปี ค.ศ. และหมวดกิจกรรมที่มีอัลบั้มเผยแพร่แล้ว สำหรับแถบกรองหน้า /albums */
export async function listAlbumFilters(): Promise<AlbumFilters> {
  const rows = await prisma.siteAlbum.findMany({
    where: { status: "published" },
    select: { eventDate: true, category: true },
  });
  const years = new Set<number>();
  const categories = new Set<string>();
  for (const row of rows) {
    years.add(row.eventDate.getUTCFullYear());
    const cat = row.category?.trim();
    if (cat) categories.add(cat);
  }
  return {
    years: Array.from(years).sort((a, b) => b - a),
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b, "th")),
  };
}

export async function getAlbumBySlug(slug: string): Promise<PublicAlbum | null> {
  const row = await prisma.siteAlbum.findFirst({ where: { slug, status: "published" } });
  if (!row) return null;
  const { card, items } = toAlbumCard(row);
  return {
    ...card,
    body: paragraphs(row.body),
    items,
  };
}

/** สลักของโครงการ ข่าว อัลบั้ม หนังสือ และสินค้าที่เผยแพร่แล้วทั้งหมด (ใช้ทำแผนผังเว็บ) */
export async function listPublishedSlugs(): Promise<{
  projects: string[];
  news: string[];
  albums: string[];
  books: string[];
  products: string[];
}> {
  const [projects, news, albums, books, products] = await Promise.all([
    prisma.siteProject.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { publishedAt: "desc" } }),
    prisma.siteNews.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { newsDate: "desc" } }),
    prisma.siteAlbum.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { eventDate: "desc" } }),
    prisma.siteBook.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { issueDate: "desc" } }),
    prisma.siteProduct.findMany({ where: { status: "published" }, select: { slug: true }, orderBy: { publishedAt: "desc" } }),
  ]);
  return {
    projects: projects.map((p) => p.slug),
    news: news.map((n) => n.slug),
    albums: albums.map((a) => a.slug),
    books: books.map((b) => b.slug),
    products: products.map((p) => p.slug),
  };
}