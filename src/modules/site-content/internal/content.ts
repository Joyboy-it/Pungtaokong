import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { KIND_SPECS } from "../kinds";
import type { ContentKind, ContentStatus } from "../kinds";
import { SiteContentError } from "./errors";
import { MEDIA_FIELDS, bangkokDate, parseContent } from "./parse";
import type { FormValues } from "./parse";

type Row = {
  id: string;
  status: ContentStatus;
  authorId: string;
  publishedBy: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  rejectReason?: string | null;
} & Record<string, unknown>;

/** ส่วนของ Prisma delegate ที่ทุกตารางเนื้อหาใช้ร่วมกัน (คอลัมน์สถานะเหมือนกันทุกตาราง) */
type Delegate = {
  create(args: { data: Record<string, unknown> }): Promise<Row>;
  findUnique(args: { where: { id: string } }): Promise<Row | null>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<Row>;
  findMany(args: {
    where?: Record<string, unknown>;
    orderBy?: Record<string, "asc" | "desc">[];
    skip?: number;
    take?: number;
  }): Promise<Row[]>;
  count(args: { where?: Record<string, unknown> }): Promise<number>;
};

function delegateOf(tx: Tx, kind: ContentKind): Delegate {
  switch (kind) {
    case "projects":
      return tx.siteProject as unknown as Delegate;
    case "news":
      return tx.siteNews as unknown as Delegate;
    case "testimonials":
      return tx.siteTestimonial as unknown as Delegate;
    case "sponsors":
      return tx.siteSponsor as unknown as Delegate;
    case "announcements":
      return tx.siteAnnouncement as unknown as Delegate;
  }
}

const ENTITY_TYPES: Record<ContentKind, string> = {
  projects: "site_project",
  news: "site_news",
  testimonials: "site_testimonial",
  sponsors: "site_sponsor",
  announcements: "site_announcement",
};

export const PAGE_SIZE = 20;

function titleOf(kind: ContentKind, row: Row): string {
  const raw = kind === "sponsors" ? row.name : kind === "testimonials" ? row.quote : row.title;
  const value = typeof raw === "string" ? raw : "";
  return Array.from(value).length > 80 ? `${Array.from(value).slice(0, 80).join("")}…` : value;
}

function requireView(actor: Actor): void {
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    throw new SiteContentError("FORBIDDEN", "Missing content permission");
  }
}

function requireManage(actor: Actor): void {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
}

function requirePublish(actor: Actor): void {
  if (!can(actor, "content.publish")) throw new SiteContentError("FORBIDDEN", "Missing permission content.publish");
}

const jsonSafe = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

async function assertMediaExist(tx: Tx, kind: ContentKind, data: Record<string, unknown>): Promise<void> {
  for (const field of MEDIA_FIELDS[kind]) {
    const id = data[field];
    if (typeof id !== "string") continue;
    const found = await tx.siteMedia.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new SiteContentError("INVALID_INPUT", "ไม่พบภาพที่เลือก กรุณาอัปโหลดภาพใหม่");
  }
}

async function load(tx: Tx, kind: ContentKind, id: string): Promise<Row> {
  const row = await delegateOf(tx, kind).findUnique({ where: { id } });
  if (!row) throw new SiteContentError("NOT_FOUND", "Content item not found");
  return row;
}

export async function createItem(tx: Tx, actor: Actor, kind: ContentKind, values: FormValues): Promise<{ id: string }> {
  requireManage(actor);
  const data = parseContent(kind, values);
  await assertMediaExist(tx, kind, data);
  const slug = kind === "projects" || kind === "news" ? { slug: randomUUID().slice(0, 8) } : {};
  const row = await delegateOf(tx, kind).create({
    data: { ...data, ...slug, status: "draft", authorId: actor.id },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: row.id,
    action: "create",
    after: jsonSafe({ status: "draft", ...data }),
  });
  return { id: row.id };
}

/** แก้เนื้อหา: รายการที่เผยแพร่ เลิกแสดง หรือไม่อนุมัติ จะกลับเป็นฉบับร่าง และต้องเผยแพร่ใหม่ */
export async function updateItem(
  tx: Tx,
  actor: Actor,
  kind: ContentKind,
  id: string,
  values: FormValues,
): Promise<void> {
  requireManage(actor);
  const before = await load(tx, kind, id);
  const data = parseContent(kind, values);
  await assertMediaExist(tx, kind, data);
  const reset = {
    status: "draft",
    authorId: actor.id,
    publishedBy: null,
    publishedAt: null,
    updatedAt: new Date(),
    ...(kind === "announcements" ? { rejectReason: null } : {}),
  };
  await delegateOf(tx, kind).update({ where: { id }, data: { ...data, ...reset } });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "update",
    before: jsonSafe({ status: before.status, title: titleOf(kind, before) }),
    after: jsonSafe({ status: "draft", ...data }),
  });
}

/** เผยแพร่ฉบับร่าง (หรือแสดงอีกครั้งหลังเลิกแสดง) ผู้แก้ล่าสุดเผยแพร่เองไม่ได้ */
export async function publishItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<void> {
  requirePublish(actor);
  const row = await load(tx, kind, id);
  if (row.status !== "draft" && row.status !== "archived") {
    throw new SiteContentError("INVALID_STATE", "Only a draft or archived item can be published");
  }
  if (row.authorId === actor.id) {
    throw new SiteContentError("SAME_PERSON", "The person who last edited an item cannot publish it");
  }
  await delegateOf(tx, kind).update({
    where: { id },
    data: { status: "published", publishedBy: actor.id, publishedAt: new Date(), updatedAt: new Date() },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "publish",
    before: { status: row.status },
    after: { status: "published", authorId: row.authorId },
  });
}

/** เลิกแสดง: เอาออกจากหน้าเว็บ เก็บแถวไว้ ไม่ลบ */
export async function archiveItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<void> {
  requirePublish(actor);
  const row = await load(tx, kind, id);
  if (row.status !== "published") throw new SiteContentError("INVALID_STATE", "Only a published item can be archived");
  await delegateOf(tx, kind).update({ where: { id }, data: { status: "archived", updatedAt: new Date() } });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "archive",
    before: { status: "published" },
    after: { status: "archived" },
  });
}

/** ไม่อนุมัติประกาศพร้อมเหตุผล (เฉพาะประกาศที่รอตรวจ) ผู้เขียนปฏิเสธของตนเองไม่ได้ */
export async function rejectAnnouncement(tx: Tx, actor: Actor, id: string, reason: string): Promise<void> {
  requirePublish(actor);
  const trimmed = reason.trim();
  if (trimmed.length === 0) throw new SiteContentError("REASON_REQUIRED", "A reason is required");
  const row = await load(tx, "announcements", id);
  if (row.status !== "draft") throw new SiteContentError("INVALID_STATE", "Only a pending announcement can be rejected");
  if (row.authorId === actor.id) {
    throw new SiteContentError("SAME_PERSON", "The person who last edited an item cannot review it");
  }
  await delegateOf(tx, "announcements").update({
    where: { id },
    data: { status: "rejected", rejectReason: trimmed.slice(0, 500), updatedAt: new Date() },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES.announcements,
    entityId: id,
    action: "reject",
    before: { status: "draft" },
    after: { status: "rejected" },
    reason: trimmed.slice(0, 500),
  });
}

export type AdminListItem = {
  id: string;
  title: string;
  status: ContentStatus;
  authorId: string;
  updatedAt: Date;
  publishedAt: Date | null;
};

export type AdminList = {
  items: AdminListItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ContentStatus, number>;
};

export async function listItems(
  tx: Tx,
  actor: Actor,
  kind: ContentKind,
  o: { status?: ContentStatus; page?: number } = {},
): Promise<AdminList> {
  requireView(actor);
  const delegate = delegateOf(tx, kind);
  const page = Math.max(1, Math.floor(o.page ?? 1));
  const where = o.status ? { status: o.status } : {};
  const [rows, total, draft, published, archived, rejected] = await Promise.all([
    delegate.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    delegate.count({ where }),
    delegate.count({ where: { status: "draft" } }),
    delegate.count({ where: { status: "published" } }),
    delegate.count({ where: { status: "archived" } }),
    delegate.count({ where: { status: "rejected" } }),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      title: titleOf(kind, row),
      status: row.status,
      authorId: row.authorId,
      updatedAt: row.updatedAt,
      publishedAt: row.publishedAt,
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
    counts: { draft, published, archived, rejected },
  };
}

export type AdminDetail = {
  id: string;
  status: ContentStatus;
  authorId: string;
  publishedBy: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  rejectReason: string | null;
  values: FormValues;
};

export async function getItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<AdminDetail> {
  requireView(actor);
  const row = await load(tx, kind, id);
  return {
    id: row.id,
    status: row.status,
    authorId: row.authorId,
    publishedBy: row.publishedBy,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    rejectReason: row.rejectReason ?? null,
    values: toFormValues(kind, row),
  };
}

function toFormValues(kind: ContentKind, row: Row): FormValues {
  const values: FormValues = {};
  for (const field of KIND_SPECS[kind].fields) {
    const raw = row[field.name];
    if (raw === null || raw === undefined) values[field.name] = "";
    else if (field.type === "checkbox") values[field.name] = raw === true ? "true" : "";
    else if (field.type === "date" && raw instanceof Date) {
      // newsDate เป็นคอลัมน์ DATE (เที่ยงคืน UTC) ส่วนช่วงเวลาแสดงเป็น timestamptz ตามเวลาไทย
      values[field.name] = field.name === "newsDate" ? raw.toISOString().slice(0, 10) : bangkokDate(raw);
    } else values[field.name] = String(raw);
  }
  return values;
}

/** จำนวนฉบับร่าง/รอตรวจของแต่ละประเภท สำหรับหน้ารวมของเมนูเว็บไซต์ */
export async function pendingCounts(tx: Tx, actor: Actor, kinds: readonly ContentKind[]): Promise<Record<ContentKind, number>> {
  requireView(actor);
  const entries = await Promise.all(
    kinds.map(async (kind) => [kind, await delegateOf(tx, kind).count({ where: { status: "draft" } })] as const),
  );
  return Object.fromEntries(entries) as Record<ContentKind, number>;
}
