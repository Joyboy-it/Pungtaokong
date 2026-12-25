import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { readStoredAlbumItems } from "../albums";
import { KIND_SPECS } from "../kinds";
import type { ContentKind, ContentStatus } from "../kinds";
import { markUploadReplaced, resolveBookUpload } from "./book-uploads";
import { SiteContentError } from "./errors";
import { MEDIA_FIELDS, albumFormValues, bangkokDate, normalizeContentValues, parseContent } from "./parse";
import type { FormValues } from "./parse";

type Row = {
  id: string;
  status: ContentStatus;
  authorId: string;
  publishedBy: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** ฉบับแก้ไขของรายการที่แสดงอยู่ (ค่าฟอร์ม) ADR 0012 */
  draft?: unknown;
  draftAuthorId?: string | null;
  draftUpdatedAt?: Date | null;
  showFrom?: Date | null;
  showUntil?: Date | null;
} & Record<string, unknown>;

/** รายการที่แสดงอยู่และมีฉบับแก้ไขรอเผยแพร่ */
const hasDraft = (row: Row): boolean => row.draftAuthorId != null;

/** ผู้แก้ล่าสุด: ผู้แก้ฉบับแก้ไขถ้ามี ไม่เช่นนั้นผู้แก้ของรายการ คนนี้เผยแพร่เองไม่ได้ */
const lastEditorOf = (row: Row): string => row.draftAuthorId ?? row.authorId;

/** ค่าฟอร์มของฉบับแก้ไข (ข้อความทุกช่อง) */
function draftValues(row: Row): FormValues {
  const raw = row.draft && typeof row.draft === "object" ? (row.draft as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

/** สถานะ draft ของแท็บ "ฉบับร่าง": ฉบับร่างจริง หรือรายการที่แสดงอยู่แต่มีฉบับแก้ไข */
const PENDING_WHERE = { OR: [{ status: "draft" }, { draftAuthorId: { not: null } }] };

/** ล้างฉบับแก้ไขในคำสั่ง update */
const CLEAR_DRAFT = { draft: Prisma.DbNull, draftAuthorId: null, draftUpdatedAt: null };

/** ส่วนของ Prisma delegate ที่ทุกตารางเนื้อหาใช้ร่วมกัน (คอลัมน์สถานะเหมือนกันทุกตาราง) */
type Delegate = {
  create(args: { data: Record<string, unknown> }): Promise<Row>;
  findUnique(args: { where: { id: string } }): Promise<Row | null>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<Row>;
  updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }>;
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
    case "albums":
      return tx.siteAlbum as unknown as Delegate;
    case "products":
      return tx.siteProduct as unknown as Delegate;
    case "testimonials":
      return tx.siteTestimonial as unknown as Delegate;
    case "sponsors":
      return tx.siteSponsor as unknown as Delegate;
    case "books":
      return tx.siteBook as unknown as Delegate;
  }
}

const ENTITY_TYPES: Record<ContentKind, string> = {
  projects: "site_project",
  news: "site_news",
  albums: "site_album",
  products: "site_product",
  testimonials: "site_testimonial",
  sponsors: "site_sponsor",
  books: "site_book",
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
    const raw = data[field];
    const ids = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
    for (const id of ids) {
      if (typeof id !== "string") continue;
      const found = await tx.siteMedia.findUnique({ where: { id }, select: { id: true } });
      if (!found) throw new SiteContentError("INVALID_INPUT", "ไม่พบภาพที่เลือก กรุณาอัปโหลดภาพใหม่");
    }
  }
}

/**
 * หนังสือ: แปลงรหัสงานอัปโหลด (ค่าฟอร์ม uploadId) เป็นคอลัมน์รายการหน้า ประเภทอื่นไม่มีคอลัมน์เพิ่ม
 * actor ให้ตรวจว่าผู้บันทึกเป็นผู้สร้างงาน (ตอนเผยแพร่ไม่ส่ง เพราะผู้เผยแพร่เป็นอีกคน)
 */
async function bookColumns(tx: Tx, kind: ContentKind, data: Record<string, unknown>, o: { before?: Row; actor?: Actor } = {}): Promise<Record<string, unknown>> {
  if (kind !== "books") return {};
  const uploadId = data.uploadId as string;
  const pending = o.before?.draft && typeof o.before.draft === "object" ? (o.before.draft as Record<string, unknown>).uploadId : undefined;
  const alreadyOnBook = !!o.before && (o.before.uploadId === uploadId || pending === uploadId);
  return resolveBookUpload(tx, uploadId, {
    ...(o.before ? { bookId: o.before.id } : {}),
    ...(o.actor ? { checkOwner: { actorId: o.actor.id, allowIfAlreadyOnBook: alreadyOnBook } } : {}),
  });
}

/** หนังสือที่เปลี่ยนไฟล์ PDF: งานเดิมเริ่มนับระยะเก็บรักษา */
async function releaseReplacedUpload(tx: Tx, kind: ContentKind, before: Row, columns: Record<string, unknown>): Promise<void> {
  if (kind !== "books") return;
  const old = before.uploadId;
  if (typeof old === "string" && old !== columns.uploadId) await markUploadReplaced(tx, old);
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
  const columns = await bookColumns(tx, kind, data, { actor });
  const slug = kind === "projects" || kind === "news" || kind === "albums" || kind === "books" || kind === "products" ? { slug: randomUUID().slice(0, 8) } : {};
  const row = await delegateOf(tx, kind).create({
    data: { ...data, ...columns, ...slug, status: "draft", authorId: actor.id },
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

/**
 * แก้เนื้อหา: รายการที่แสดงอยู่เก็บเป็นฉบับแก้ไข เว็บยังแสดงฉบับเดิมจนกว่าอีกคนจะเผยแพร่ฉบับแก้ไข (ADR 0012)
 * รายการเลิกแสดงจะกลับเป็นฉบับร่าง และต้องเผยแพร่ใหม่
 */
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
  const columns = await bookColumns(tx, kind, data, { before, actor });
  if (before.status === "published") {
    await delegateOf(tx, kind).update({
      where: { id },
      data: {
        draft: normalizeContentValues(kind, values) as Prisma.InputJsonValue,
        draftAuthorId: actor.id,
        draftUpdatedAt: new Date(),
      },
    });
    await record(tx, {
      actorId: actor.id,
      entityType: ENTITY_TYPES[kind],
      entityId: id,
      action: "update",
      before: jsonSafe({ status: before.status, title: titleOf(kind, before), hasDraft: hasDraft(before) }),
      after: jsonSafe({ status: "published", pendingEdit: true, ...data }),
    });
    return;
  }
  const reset = {
    status: "draft",
    authorId: actor.id,
    publishedBy: null,
    publishedAt: null,
    updatedAt: new Date(),
  };
  await delegateOf(tx, kind).update({ where: { id }, data: { ...data, ...columns, ...reset } });
  await releaseReplacedUpload(tx, kind, before, columns);
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "update",
    before: jsonSafe({ status: before.status, title: titleOf(kind, before) }),
    after: jsonSafe({ status: "draft", ...data }),
  });
}

/** เผยแพร่ฉบับร่าง ฉบับแก้ไขของรายการที่แสดงอยู่ (หรือแสดงอีกครั้งหลังเลิกแสดง) ผู้แก้ล่าสุดเผยแพร่เองไม่ได้ */
/**
 * ใช้ฉบับแก้ไขที่ผู้ตรวจโหลดมาเท่านั้น ถ้ามีคนแก้ฉบับแก้ไขหรือทิ้งไปก่อนหน้านี้ (draft_updated_at เปลี่ยน)
 * ต้องไม่เผยแพร่หรือรวมฉบับเก่า และต้องไม่ล้างฉบับใหม่ของอีกคนทิ้ง
 */
async function applyIfDraftUnchanged(tx: Tx, kind: ContentKind, row: Row, data: Record<string, unknown>): Promise<void> {
  const { count } = await delegateOf(tx, kind).updateMany({
    where: { id: row.id, status: "published", draftUpdatedAt: row.draftUpdatedAt },
    data,
  });
  if (count !== 1) throw new SiteContentError("INVALID_STATE", "The pending edit changed while you were reviewing it; reload and review it again");
}

export async function publishItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<void> {
  requirePublish(actor);
  const row = await load(tx, kind, id);
  const pendingEdit = row.status === "published" && hasDraft(row);
  if (!pendingEdit && row.status !== "draft" && row.status !== "archived") {
    throw new SiteContentError("INVALID_STATE", "Only a draft, archived item or pending edit can be published");
  }
  if (lastEditorOf(row) === actor.id) {
    throw new SiteContentError("SAME_PERSON", "The person who last edited an item cannot publish it");
  }
  if (pendingEdit) {
    // ตรวจฉบับแก้ไขอีกรอบ แล้วคัดลอกลงคอลัมน์ ผู้แก้ฉบับแก้ไขกลายเป็น author_id ผู้กดเป็น published_by ใน UPDATE เดียว (CHECK ที่ฐานข้อมูลตรวจกฎสองคน)
    const data = parseContent(kind, draftValues(row));
    await assertMediaExist(tx, kind, data);
    const columns = await bookColumns(tx, kind, data, { before: row });
    // published_at คงเดิม แก้คำผิดแล้วเผยแพร่ ไม่ควรดันรายการขึ้นไปอยู่บนสุดของการเรียง
    await applyIfDraftUnchanged(tx, kind, row, {
      ...data,
      ...columns,
      authorId: row.draftAuthorId,
      publishedBy: actor.id,
      updatedAt: new Date(),
      ...CLEAR_DRAFT,
    });
    await releaseReplacedUpload(tx, kind, row, columns);
    await record(tx, {
      actorId: actor.id,
      entityType: ENTITY_TYPES[kind],
      entityId: id,
      action: "publish",
      before: jsonSafe({ status: "published", title: titleOf(kind, row) }),
      after: jsonSafe({ status: "published", pendingEdit: true, authorId: row.draftAuthorId, ...data }),
    });
    return;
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

/**
 * เลิกแสดง: เอาออกจากหน้าเว็บ เก็บแถวไว้ ไม่ลบ ถ้ามีฉบับแก้ไขจะรวมเข้าคอลัมน์ (งานที่แก้ไว้ไม่หาย)
 * และผู้แก้ฉบับแก้ไขเป็น author_id การแสดงอีกครั้งจึงต้องให้คนอื่นเผยแพร่
 */
export async function archiveItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<void> {
  requirePublish(actor);
  const row = await load(tx, kind, id);
  if (row.status !== "published") throw new SiteContentError("INVALID_STATE", "Only a published item can be archived");
  const merged = hasDraft(row);
  const data = merged ? parseContent(kind, draftValues(row)) : {};
  if (merged) {
    const columns = await bookColumns(tx, kind, data, { before: row });
    await applyIfDraftUnchanged(tx, kind, row, { ...data, ...columns, authorId: row.draftAuthorId, status: "archived", updatedAt: new Date(), ...CLEAR_DRAFT });
    await releaseReplacedUpload(tx, kind, row, columns);
  } else {
    await delegateOf(tx, kind).update({ where: { id }, data: { status: "archived", updatedAt: new Date() } });
  }
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "archive",
    before: { status: "published" },
    after: { status: "archived", ...(merged ? { mergedPendingEdit: true, authorId: row.draftAuthorId } : {}) },
  });
}

/** ทิ้งฉบับแก้ไขของรายการที่แสดงอยู่ กลับไปใช้ฉบับที่แสดงอยู่ */
export async function discardItemDraft(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<void> {
  requireManage(actor);
  const row = await load(tx, kind, id);
  if (!hasDraft(row)) throw new SiteContentError("INVALID_STATE", "There is no pending edit to discard");
  await delegateOf(tx, kind).update({
    where: { id },
    data: CLEAR_DRAFT,
  });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY_TYPES[kind],
    entityId: id,
    action: "discard_draft",
    before: jsonSafe({ status: row.status, draftAuthorId: row.draftAuthorId, draft: row.draft }),
    after: { status: row.status, hasDraft: false },
  });
}

export type AdminListItem = {
  id: string;
  /** ชื่อของฉบับที่แสดงอยู่ (ไม่ใช่ฉบับแก้ไข) */
  title: string;
  status: ContentStatus;
  /** มีฉบับแก้ไขรอเผยแพร่ (เฉพาะรายการที่แสดงอยู่) */
  hasDraft: boolean;
  /** ผู้แก้ล่าสุด (ผู้แก้ฉบับแก้ไขถ้ามี) */
  authorId: string;
  /** เวลาแก้ล่าสุด (เวลาของฉบับแก้ไขถ้ามี) */
  updatedAt: Date;
  publishedAt: Date | null;
  /** ช่วงเวลาแสดงของฉบับที่แสดงอยู่ (เฉพาะผู้สนับสนุน ประเภทอื่นเป็น null) */
  showFrom: Date | null;
  showUntil: Date | null;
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
  // แท็บ "ฉบับร่าง" รวมรายการที่แสดงอยู่แต่มีฉบับแก้ไขรอ (ADR 0012)
  const where = o.status === "draft" ? PENDING_WHERE : o.status ? { status: o.status } : {};
  const [rows, total, draft, published, archived] = await Promise.all([
    delegate.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    delegate.count({ where }),
    delegate.count({ where: PENDING_WHERE }),
    delegate.count({ where: { status: "published" } }),
    delegate.count({ where: { status: "archived" } }),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      title: titleOf(kind, row),
      status: row.status,
      hasDraft: hasDraft(row),
      authorId: lastEditorOf(row),
      updatedAt: row.draftUpdatedAt ?? row.updatedAt,
      publishedAt: row.publishedAt,
      showFrom: row.showFrom ?? null,
      showUntil: row.showUntil ?? null,
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
    counts: { draft, published, archived },
  };
}

export type AdminDetail = {
  id: string;
  status: ContentStatus;
  /** ผู้แก้ของฉบับที่แสดงอยู่ */
  authorId: string;
  publishedBy: string | null;
  publishedAt: Date | null;
  /** เวลาแก้ล่าสุด (เวลาของฉบับแก้ไขถ้ามี) */
  updatedAt: Date;
  /** มีฉบับแก้ไขรอเผยแพร่ (เฉพาะรายการที่แสดงอยู่) */
  hasDraft: boolean;
  /** ผู้แก้ล่าสุด (ผู้แก้ฉบับแก้ไขถ้ามี) คนนี้เผยแพร่เองไม่ได้ */
  lastEditorId: string;
  /** ชื่อของฉบับที่แสดงอยู่ */
  liveTitle: string;
  /** ค่าในฟอร์ม: ฉบับแก้ไขถ้ามี ไม่เช่นนั้นฉบับในคอลัมน์ */
  values: FormValues;
};

export async function getItem(tx: Tx, actor: Actor, kind: ContentKind, id: string): Promise<AdminDetail> {
  requireView(actor);
  const row = await load(tx, kind, id);
  const pending = hasDraft(row);
  return {
    id: row.id,
    status: row.status,
    authorId: row.authorId,
    publishedBy: row.publishedBy,
    publishedAt: row.publishedAt,
    updatedAt: row.draftUpdatedAt ?? row.updatedAt,
    hasDraft: pending,
    lastEditorId: lastEditorOf(row),
    liveTitle: titleOf(kind, row),
    values: kind === "projects" || kind === "news" || kind === "products"
      ? albumFormValues(pending ? { ...blankValues(kind), ...draftValues(row) } : toFormValues(kind, row))
      : pending ? { ...blankValues(kind), ...draftValues(row) } : toFormValues(kind, row),
  };
}

function blankValues(kind: ContentKind): FormValues {
  return Object.fromEntries(KIND_SPECS[kind].fields.map((field) => [field.name, ""]));
}

function toFormValues(kind: ContentKind, row: Row): FormValues {
  const values: FormValues = {};
  for (const field of KIND_SPECS[kind].fields) {
    const raw = row[field.name];
    if (raw === null || raw === undefined) values[field.name] = "";
    else if (field.type === "checkbox") values[field.name] = raw === true ? "true" : "";
    else if (field.type === "money" && typeof raw === "object" && "toFixed" in raw && typeof (raw as { toFixed?: unknown }).toFixed === "function") {
      values[field.name] = (raw as { toFixed(digits: number): string }).toFixed(2);
    } else if (field.type === "albumItems") {
      values[field.name] = JSON.stringify(readStoredAlbumItems(raw));
    } else if (field.type === "date" && raw instanceof Date) {
      // newsDate / eventDate / issueDate เป็นคอลัมน์ DATE (เที่ยงคืน UTC) ส่วนช่วงเวลาแสดงเป็น timestamptz ตามเวลาไทย
      values[field.name] =
        field.name === "newsDate" || field.name === "eventDate" || field.name === "issueDate"
          ? raw.toISOString().slice(0, 10)
          : bangkokDate(raw);
    } else if (Array.isArray(raw)) values[field.name] = raw.filter((item): item is string => typeof item === "string").join(",");
    else values[field.name] = String(raw);
  }
  if (kind === "projects" || kind === "news" || kind === "albums" || kind === "products") {
    values.coverMediaId = typeof row.coverMediaId === "string" ? row.coverMediaId : "";
  }
  return values;
}

export type ContentCount = { pending: number; published: number };

/**
 * จำนวนของแต่ละประเภท สำหรับหน้ารวมของเมนูเว็บไซต์: pending = ฉบับร่าง (นับตามแท็บเดียวกัน รวมรายการที่แสดงอยู่แต่มีฉบับแก้ไข)
 * published = รายการที่แสดงอยู่ (ยังไม่หักรายการที่หมดช่วงเวลาแสดง)
 */
export async function contentCounts(tx: Tx, actor: Actor, kinds: readonly ContentKind[]): Promise<Record<ContentKind, ContentCount>> {
  requireView(actor);
  const entries = await Promise.all(
    kinds.map(async (kind) => {
      const delegate = delegateOf(tx, kind);
      const [pending, published] = await Promise.all([
        delegate.count({ where: PENDING_WHERE }),
        delegate.count({ where: { status: "published" } }),
      ]);
      return [kind, { pending, published }] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<ContentKind, ContentCount>;
}
