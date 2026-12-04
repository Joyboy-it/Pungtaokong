import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { mkdir, open, rm, stat, statfs } from "node:fs/promises";
import path from "node:path";
import type { SiteBookUpload } from "@/generated/prisma/client";
import { prisma, withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { SOURCE_CHUNK_BYTES, checkChunk, hasEnoughSpace, requiredFreeBytes, uploadInputSchema } from "../book-rules";
import { SiteContentError } from "./errors";
import { resolveInside, storageRoot as mediaRoot, uploadMedia } from "./media";
import { hasPdfEof, hasPdfHeader } from "./sniff";

// งานอัปโหลดหนังสือ (ADR 0015): ต่อจากจุดที่ค้างได้ หน้าเดียวกันไม่ซ้ำ ต้นฉบับ PDF เก็บส่วนตัวใต้ SITE_BOOK_SOURCE_DIR

const ENTITY = "site_book_upload";

export type UploadState = {
  id: string;
  status: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  sourceBytesReceived: number;
  /** เลขหน้าที่อัปโหลดสำเร็จแล้ว */
  donePages: number[];
  /** true = พบงานเดิมของไฟล์เดียวกันและต่อจากจุดที่ค้าง */
  resumed: boolean;
};

/** ไฟล์ที่ต้องลบหลังธุรกรรมสำเร็จ (ลบแถวก่อนไฟล์เสมอ) */
export type StoredFiles = { mediaKeys: string[]; sourceKey: string | null };

function requireManage(actor: Actor): void {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
}

function requireView(actor: Actor): void {
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    throw new SiteContentError("FORBIDDEN", "Missing content permission");
  }
}

function sourceRoot(): string {
  const dir = process.env.SITE_BOOK_SOURCE_DIR?.trim();
  if (!dir) throw new SiteContentError("STORAGE_NOT_CONFIGURED", "SITE_BOOK_SOURCE_DIR is not set");
  const root = path.resolve(dir);
  const mediaDir = process.env.SITE_MEDIA_DIR?.trim();
  if (mediaDir) {
    // ต้นฉบับต้องอยู่นอกโฟลเดอร์ภาพ ไม่เช่นนั้น /media เปิดถึงได้
    const media = path.resolve(mediaDir);
    if (root === media || root.startsWith(media + path.sep) || media.startsWith(root + path.sep)) {
      throw new SiteContentError("STORAGE_NOT_CONFIGURED", "SITE_BOOK_SOURCE_DIR must be separate from SITE_MEDIA_DIR");
    }
  }
  return root;
}

/** พื้นที่ว่างของโฟลเดอร์ (ไบต์) ถ้าอ่านไม่ได้ (เช่น ไดรฟ์เครือข่าย) คืน null แล้วใช้เพดานคงที่อย่างเดียว */
async function freeBytes(dir: string): Promise<number | null> {
  try {
    await mkdir(dir, { recursive: true });
    const info = await statfs(dir);
    return Number(info.bavail) * Number(info.bsize);
  } catch (error) {
    console.error("book upload: cannot read free space:", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

async function assertSpace(remainingSourceBytes: number, pageCount: number): Promise<void> {
  const required = requiredFreeBytes(remainingSourceBytes, pageCount);
  for (const dir of [sourceRoot(), mediaRoot()]) {
    const free = await freeBytes(dir);
    if (free !== null && !hasEnoughSpace(free, required)) {
      throw new SiteContentError("STORAGE_FULL", "Not enough free storage for this book");
    }
  }
}

const lock = (tx: Tx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

/** ล็อกงานอัปโหลดหนึ่งงาน (ใช้ร่วมกับการล้างงานค้าง ไม่ให้ชนกับการอัปโหลดที่กำลังเกิดขึ้น) */
export const lockUpload = (tx: Tx, id: string) => lock(tx, `book-upload-source:${id}`);

async function loadOwned(tx: Tx, actor: Actor, id: string) {
  const row = await tx.siteBookUpload.findUnique({ where: { id } });
  if (!row) throw new SiteContentError("NOT_FOUND", "Upload not found");
  // งานของคนอื่นถือว่าไม่พบ ไม่บอกว่ามีอยู่
  if (row.createdBy !== actor.id) throw new SiteContentError("NOT_FOUND", "Upload not found");
  return row;
}

async function stateOf(tx: Tx, row: SiteBookUpload, resumed: boolean): Promise<UploadState> {
  const pages = await tx.siteBookUploadPage.findMany({ where: { uploadId: row.id }, select: { pageNo: true }, orderBy: { pageNo: "asc" } });
  return {
    id: row.id,
    status: row.status,
    fileName: row.fileName,
    fileSize: row.fileSize,
    pageCount: row.pageCount,
    pageWidth: row.pageWidth,
    pageHeight: row.pageHeight,
    sourceBytesReceived: row.sourceBytesReceived,
    donePages: pages.map((page) => page.pageNo),
    resumed,
  };
}

/** สร้างงานอัปโหลด หรือต่องานเดิมของคนเดียวกันที่ไฟล์ลายนิ้วมือเดียวกันและยังไม่เสร็จ */
export async function createOrResumeUpload(tx: Tx, actor: Actor, raw: unknown): Promise<UploadState> {
  requireManage(actor);
  const parsed = uploadInputSchema.safeParse(raw);
  if (!parsed.success) throw new SiteContentError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "ข้อมูลไฟล์ไม่ถูกต้อง");
  const input = parsed.data;
  // ล็อกตามคนและไฟล์ กันสองแท็บสร้างงานซ้ำพร้อมกัน
  await lock(tx, `book-upload:${actor.id}:${input.fingerprint}`);

  const existing = await tx.siteBookUpload.findFirst({
    where: { createdBy: actor.id, fingerprint: input.fingerprint, status: "uploading" },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return stateOf(tx, existing, true);

  await assertSpace(input.fileSize, input.pageCount);
  const row = await tx.siteBookUpload.create({
    data: {
      createdBy: actor.id,
      fileName: input.fileName,
      fileSize: input.fileSize,
      fingerprint: input.fingerprint,
      pageCount: input.pageCount,
      pageWidth: input.pageWidth,
      pageHeight: input.pageHeight,
    },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: ENTITY,
    entityId: row.id,
    action: "create",
    after: { fileName: row.fileName, fileSize: row.fileSize, pageCount: row.pageCount },
  });
  return stateOf(tx, row, false);
}

export async function getUploadState(tx: Tx, actor: Actor, id: string): Promise<UploadState> {
  requireManage(actor);
  return stateOf(tx, await loadOwned(tx, actor, id), true);
}

/** อัปโหลดหน้าหนึ่ง (ภาพเต็มและภาพย่อ) ส่งซ้ำได้ ถ้าหน้านั้นมีแล้วคืนของเดิมโดยไม่สร้างภาพใหม่ */
export async function uploadPage(
  tx: Tx,
  actor: Actor,
  id: string,
  pageNo: number,
  files: { full: Uint8Array; thumb: Uint8Array },
): Promise<{ pageNo: number; mediaId: string; thumbMediaId: string; existing: boolean }> {
  requireManage(actor);
  await lock(tx, `book-upload-page:${id}:${pageNo}`);
  const session = await loadOwned(tx, actor, id);
  if (session.status !== "uploading") throw new SiteContentError("INVALID_STATE", "The upload is no longer accepting pages");
  if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > session.pageCount) {
    throw new SiteContentError("INVALID_INPUT", "เลขหน้าอยู่นอกช่วงของไฟล์");
  }

  const found = await tx.siteBookUploadPage.findUnique({ where: { uploadId_pageNo: { uploadId: id, pageNo } } });
  if (found) return { pageNo, mediaId: found.mediaId, thumbMediaId: found.thumbMediaId, existing: true };

  const label = String(pageNo).padStart(4, "0");
  const full = await uploadMedia(tx, actor, { name: `page-${label}.webp`, bytes: files.full });
  const thumb = await uploadMedia(tx, actor, { name: `page-${label}-thumb.webp`, bytes: files.thumb });
  await tx.siteBookUploadPage.create({ data: { uploadId: id, pageNo, mediaId: full.id, thumbMediaId: thumb.id } });
  await tx.siteBookUpload.update({ where: { id }, data: { updatedAt: new Date() } });
  return { pageNo, mediaId: full.id, thumbMediaId: thumb.id, existing: false };
}

/** รับชิ้นของต้นฉบับ PDF รับเฉพาะชิ้นที่ต่อจากไบต์ที่ได้แล้ว ชิ้นที่ได้แล้วส่งซ้ำได้ ไม่เสียหาย */
export async function appendSource(tx: Tx, actor: Actor, id: string, offset: number, bytes: Uint8Array): Promise<UploadState> {
  requireManage(actor);
  await lock(tx, `book-upload-source:${id}`);
  const session = await loadOwned(tx, actor, id);
  if (session.status !== "uploading") throw new SiteContentError("INVALID_STATE", "The upload is no longer accepting data");
  if (bytes.byteLength === 0) throw new SiteContentError("EMPTY", "The chunk is empty");
  if (bytes.byteLength > SOURCE_CHUNK_BYTES) throw new SiteContentError("TOO_LARGE", "The chunk is larger than 8 MB");

  const verdict = checkChunk(session.sourceBytesReceived, session.fileSize, offset, bytes.byteLength);
  if (verdict === "duplicate") return stateOf(tx, session, true);
  if (verdict === "overflow") throw new SiteContentError("INVALID_INPUT", "ไฟล์ที่ส่งใหญ่กว่าที่แจ้งไว้");
  if (verdict === "mismatch") throw new SiteContentError("OFFSET_MISMATCH", "The chunk does not continue from the received bytes");
  if (offset === 0 && !hasPdfHeader(bytes)) throw new SiteContentError("INVALID_TYPE", "The file does not start with a PDF header");

  // ตรวจพื้นที่ซ้ำทุกชิ้น เพื่อหยุดก่อนดิสก์เต็มกลางทาง
  await assertSpace(session.fileSize - session.sourceBytesReceived, 0);

  const key = session.sourceStorageKey ?? `${id.slice(0, 2)}/${id}.pdf`;
  const target = resolveInside(sourceRoot(), key);
  await mkdir(path.dirname(target), { recursive: true });
  // เขียนตามตำแหน่งแล้วตัดท้าย: ถ้าชิ้นก่อนหน้าเขียนลงไฟล์แล้วแต่ธุรกรรมย้อนกลับ ส่งซ้ำก็ทับที่เดิม ไฟล์ไม่เพี้ยน
  const handle = await open(target, constants.O_RDWR | constants.O_CREAT);
  try {
    await handle.write(bytes, 0, bytes.byteLength, offset);
    await handle.truncate(offset + bytes.byteLength);
  } finally {
    await handle.close();
  }
  const updated = await tx.siteBookUpload.update({
    where: { id },
    data: { sourceStorageKey: key, sourceBytesReceived: offset + bytes.byteLength, updatedAt: new Date() },
  });
  return stateOf(tx, updated, true);
}

async function readEdges(file: string, size: number): Promise<{ head: Uint8Array; tail: Uint8Array }> {
  const handle = await open(file, "r");
  try {
    const length = Math.min(1024, size);
    const head = new Uint8Array(length);
    await handle.read(head, 0, length, 0);
    const tail = new Uint8Array(length);
    await handle.read(tail, 0, length, size - length);
    return { head, tail };
  } finally {
    await handle.close();
  }
}

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

/** ปิดงาน: ตรวจว่าครบทุกหน้า ต้นฉบับครบและเป็น PDF จริง (หัวไฟล์และ %%EOF) แล้วเปลี่ยนเป็น complete */
export async function finishUpload(actor: Actor, id: string): Promise<UploadState> {
  requireManage(actor);
  const session = await prisma.siteBookUpload.findUnique({ where: { id } });
  if (!session || session.createdBy !== actor.id) throw new SiteContentError("NOT_FOUND", "Upload not found");
  if (session.status === "complete") return withTransaction(async (tx) => stateOf(tx, session, true));
  if (session.status !== "uploading") throw new SiteContentError("INVALID_STATE", "The upload is not active");

  const pages = await prisma.siteBookUploadPage.count({ where: { uploadId: id } });
  if (pages !== session.pageCount) throw new SiteContentError("INVALID_STATE", "ยังอัปโหลดหน้าไม่ครบ กรุณาลองหน้าที่ล้มเหลวอีกครั้ง");
  if (session.sourceBytesReceived !== session.fileSize || !session.sourceStorageKey) {
    throw new SiteContentError("INVALID_STATE", "ยังอัปโหลดไฟล์ต้นฉบับไม่ครบ");
  }

  const file = resolveInside(sourceRoot(), session.sourceStorageKey);
  const onDisk = await stat(file).catch(() => null);
  if (!onDisk || onDisk.size !== session.fileSize) throw new SiteContentError("INVALID_STATE", "ไฟล์ต้นฉบับที่เก็บไว้ไม่ครบ กรุณาอัปโหลดใหม่");
  const { head, tail } = await readEdges(file, onDisk.size);
  if (!hasPdfHeader(head) || !hasPdfEof(tail)) {
    throw new SiteContentError("INVALID_TYPE", "The stored file is not a complete PDF");
  }
  // คำนวณนอกธุรกรรม ไฟล์ใหญ่ใช้เวลาหลายวินาที
  const sha256 = await sha256Of(file);

  return withTransaction(async (tx) => {
    await lock(tx, `book-upload-source:${id}`);
    const fresh = await loadOwned(tx, actor, id);
    if (fresh.status !== "uploading" || fresh.sourceBytesReceived !== session.sourceBytesReceived) {
      throw new SiteContentError("INVALID_STATE", "The upload changed while it was being checked");
    }
    const now = new Date();
    const done = await tx.siteBookUpload.update({
      where: { id },
      data: { status: "complete", sourceSha256: sha256, completedAt: now, updatedAt: now },
    });
    await record(tx, {
      actorId: actor.id,
      entityType: ENTITY,
      entityId: id,
      action: "finish",
      after: { pageCount: done.pageCount, fileSize: done.fileSize, sourceSha256: sha256 },
    });
    return stateOf(tx, done, true);
  });
}

/**
 * ลบแถวภาพทุกหน้าและแถวหน้า แล้วตั้งสถานะ purged คืนรายการไฟล์ที่ต้องลบ (ผู้เรียกลบไฟล์หลังธุรกรรมสำเร็จ)
 * ผู้เรียกต้องตรวจก่อนว่าไม่มีเนื้อหาอ้างถึง
 */
export async function purgeUploadRows(tx: Tx, actorId: string, id: string, reason: string): Promise<StoredFiles> {
  const session = await tx.siteBookUpload.findUnique({ where: { id }, include: { pages: true } });
  if (!session) throw new SiteContentError("NOT_FOUND", "Upload not found");
  const mediaIds = session.pages.flatMap((page) => [page.mediaId, page.thumbMediaId]);
  const media = await tx.siteMedia.findMany({ where: { id: { in: mediaIds } }, select: { storageKey: true } });
  await tx.siteBookUploadPage.deleteMany({ where: { uploadId: id } });
  await tx.siteMedia.deleteMany({ where: { id: { in: mediaIds } } });
  await tx.siteBookUpload.update({
    where: { id },
    data: { status: "purged", sourceStorageKey: null, updatedAt: new Date() },
  });
  await record(tx, {
    actorId,
    entityType: ENTITY,
    entityId: id,
    action: "purge",
    before: { status: session.status },
    after: { reason, status: "purged", mediaDeleted: mediaIds.length, sourceDeleted: session.sourceStorageKey !== null },
  });
  return { mediaKeys: media.map((row) => row.storageKey), sourceKey: session.sourceStorageKey };
}

/** ยกเลิกงานที่ยังอัปโหลดอยู่ ล้างหน้าและต้นฉบับที่ส่งมาแล้วทันที (งานที่เสร็จแล้วยกเลิกไม่ได้) */
export async function cancelUpload(tx: Tx, actor: Actor, id: string): Promise<StoredFiles> {
  requireManage(actor);
  await lock(tx, `book-upload-source:${id}`);
  const session = await loadOwned(tx, actor, id);
  if (session.status !== "uploading") throw new SiteContentError("INVALID_STATE", "Only an active upload can be cancelled");
  await tx.siteBookUpload.update({ where: { id }, data: { status: "cancelled", updatedAt: new Date() } });
  return purgeUploadRows(tx, actor.id, id, "cancelled by the uploader");
}

/** ลบไฟล์หลังธุรกรรมสำเร็จ ลบไม่ได้ไม่ถือเป็นความผิดพลาด (ไม่มีแถวอ้างถึงแล้ว จึงไม่เปิดสาธารณะ) */
export async function deleteStoredFiles(files: StoredFiles): Promise<void> {
  for (const key of files.mediaKeys) {
    await rm(resolveInside(mediaRoot(), key), { force: true }).catch(() => undefined);
  }
  if (files.sourceKey) await rm(resolveInside(sourceRoot(), files.sourceKey), { force: true }).catch(() => undefined);
}

/** ต้นฉบับสำหรับเจ้าหน้าที่ดาวน์โหลด (บันทึก audit view_source) ผู้เรียกส่งไฟล์เป็นสตรีม ไม่โหลดทั้งไฟล์เข้าหน่วยความจำ */
export async function openSource(tx: Tx, actor: Actor, id: string): Promise<{ path: string; fileName: string; size: number }> {
  requireView(actor);
  const row = await tx.siteBookUpload.findUnique({ where: { id } });
  if (!row || row.status !== "complete" || !row.sourceStorageKey) throw new SiteContentError("NOT_FOUND", "Source not found");
  const file = resolveInside(sourceRoot(), row.sourceStorageKey);
  const onDisk = await stat(file).catch(() => null);
  if (!onDisk) throw new SiteContentError("NOT_FOUND", "Source not found");
  await record(tx, { actorId: actor.id, entityType: ENTITY, entityId: id, action: "view_source", after: { fileName: row.fileName } });
  return { path: file, fileName: row.fileName, size: onDisk.size };
}

export type BookColumns = {
  uploadId: string;
  pageMediaIds: string[];
  thumbMediaIds: string[];
  pageWidth: number;
  pageHeight: number;
};

/**
 * แปลงรหัสงานอัปโหลดเป็นรายการหน้าของหนังสือ ใช้ตอนบันทึกและตอนเผยแพร่ ต้องเป็นงานที่เสร็จแล้วและครบทุกหน้า
 * checkOwner = ผู้บันทึกต้องเป็นผู้สร้างงาน (ตอนเผยแพร่ไม่ตรวจ เพราะผู้เผยแพร่เป็นอีกคน)
 */
export async function resolveBookUpload(
  tx: Tx,
  uploadId: string,
  o: { bookId?: string; checkOwner?: { actorId: string; allowIfAlreadyOnBook: boolean } },
): Promise<BookColumns> {
  const session = await tx.siteBookUpload.findUnique({ where: { id: uploadId }, include: { pages: { orderBy: { pageNo: "asc" } } } });
  if (!session || session.status !== "complete") {
    throw new SiteContentError("INVALID_INPUT", "ไฟล์ PDF ยังอัปโหลดไม่เสร็จหรือถูกยกเลิก กรุณาอัปโหลดใหม่");
  }
  if (o.checkOwner && session.createdBy !== o.checkOwner.actorId && !o.checkOwner.allowIfAlreadyOnBook) {
    throw new SiteContentError("INVALID_INPUT", "ไฟล์ PDF นี้อัปโหลดโดยผู้อื่น กรุณาอัปโหลดไฟล์ใหม่ด้วยบัญชีของคุณ");
  }
  const complete = session.pages.length === session.pageCount && session.pages.every((page, index) => page.pageNo === index + 1);
  if (!complete) throw new SiteContentError("INVALID_INPUT", "ไฟล์ PDF มีหน้าไม่ครบ กรุณาอัปโหลดใหม่");
  // ฉบับแก้ไขของหนังสืออีกเล่มที่อ้างถึงงานนี้ก็นับว่าถูกใช้แล้ว (ไม่เช่นนั้นตอนเผยแพร่จะชน UNIQUE ของ upload_id)
  const taken = await tx.siteBook.findFirst({
    where: {
      OR: [{ uploadId }, { draft: { path: ["uploadId"], equals: uploadId } }],
      ...(o.bookId ? { id: { not: o.bookId } } : {}),
    },
    select: { id: true },
  });
  if (taken) throw new SiteContentError("INVALID_INPUT", "ไฟล์ PDF นี้ถูกใช้กับหนังสือเล่มอื่นแล้ว กรุณาอัปโหลดไฟล์ใหม่");
  if (!session.attachedAt) await tx.siteBookUpload.update({ where: { id: uploadId }, data: { attachedAt: new Date() } });
  return {
    uploadId,
    pageMediaIds: session.pages.map((page) => page.mediaId),
    thumbMediaIds: session.pages.map((page) => page.thumbMediaId),
    pageWidth: session.pageWidth,
    pageHeight: session.pageHeight,
  };
}

/** งานที่ถูกแทนด้วยฉบับใหม่: ขยับเวลาแก้ไขเพื่อเริ่มนับระยะเก็บรักษา 90 วัน */
export async function markUploadReplaced(tx: Tx, uploadId: string): Promise<void> {
  await tx.siteBookUpload.updateMany({ where: { id: uploadId, status: "complete" }, data: { updatedAt: new Date() } });
}
