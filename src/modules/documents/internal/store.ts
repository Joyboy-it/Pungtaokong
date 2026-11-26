import { createHash, randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { DocumentError } from "./errors";
import { sniffMime } from "./sniff";
import type { DocumentMime } from "./sniff";
import { assertStorageConfigured, newStorageKey, readStored, writeStored } from "./storage";

export type DocumentKind = "quote" | "invoice" | "receipt" | "payment_proof" | "other";

export type DocumentRow = {
  id: string;
  ownerType: string;
  ownerId: string;
  kind: DocumentKind;
  fileName: string;
  mime: DocumentMime;
  size: number;
  uploadedBy: string;
  uploadedAt: Date;
  removedAt: Date | null;
  removeReason: string | null;
};

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LENGTH = 200;

/** ชื่อที่ผู้ใช้ตั้ง เก็บเป็นข้อความอย่างเดียว: ตัดส่วน path อักขระควบคุม และจำกัดความยาว */
function cleanName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const stripped = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const name = Array.from(stripped).slice(0, MAX_NAME_LENGTH).join("");
  return name.length > 0 ? name : "file";
}

export async function attach(
  tx: Tx,
  by: { id: string },
  i: {
    ownerType: string;
    ownerId: string;
    kind: DocumentKind;
    file: { name: string; bytes: Uint8Array };
  },
): Promise<{ id: string }> {
  const { bytes } = i.file;
  if (bytes.byteLength === 0) throw new DocumentError("EMPTY", "The file is empty");
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new DocumentError("TOO_LARGE", "The file is larger than 10 MB");
  const mime = sniffMime(bytes);
  if (!mime) throw new DocumentError("INVALID_TYPE", "Only JPEG, PNG and PDF files are accepted");
  assertStorageConfigured();

  const id = randomUUID();
  const storageKey = newStorageKey(id);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const fileName = cleanName(i.file.name);

  // เขียนไฟล์ก่อนแถว ถ้าธุรกรรมย้อนกลับจะเหลือไฟล์กำพร้า (ยอมรับตามการออกแบบ ไม่มีแถวอ้างถึง)
  await writeStored(storageKey, bytes);
  await tx.document.create({
    data: {
      id,
      ownerType: i.ownerType,
      ownerId: i.ownerId,
      kind: i.kind,
      fileName,
      mime,
      size: bytes.byteLength,
      sha256,
      storageKey,
      uploadedBy: by.id,
    },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "document",
    entityId: id,
    action: "attach",
    after: { ownerType: i.ownerType, ownerId: i.ownerId, kind: i.kind, fileName, mime, size: bytes.byteLength, sha256 },
  });
  return { id };
}

export async function list(
  tx: Tx,
  ownerType: string,
  ownerId: string,
  o: { includeRemoved?: boolean } = {},
): Promise<DocumentRow[]> {
  const rows = await tx.document.findMany({
    where: { ownerType, ownerId, ...(o.includeRemoved ? {} : { removedAt: null }) },
    orderBy: [{ uploadedAt: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    ownerType: row.ownerType,
    ownerId: row.ownerId,
    kind: row.kind as DocumentKind,
    fileName: row.fileName,
    mime: row.mime as DocumentMime,
    size: row.size,
    uploadedBy: row.uploadedBy,
    uploadedAt: row.uploadedAt,
    removedAt: row.removedAt,
    removeReason: row.removeReason,
  }));
}

/** ถอดไฟล์ออกจากรายการ ไฟล์ยังอยู่ในที่เก็บและในประวัติ */
export async function remove(tx: Tx, by: { id: string }, id: string, reason: string): Promise<void> {
  if (reason.trim().length === 0) throw new DocumentError("REASON_REQUIRED", "A reason is required to remove a file");
  const row = await tx.document.findUnique({ where: { id } });
  if (!row) throw new DocumentError("NOT_FOUND", `Document ${id} not found`);
  if (row.removedAt) throw new DocumentError("ALREADY_REMOVED", "This file is already removed");

  await tx.document.update({
    where: { id },
    data: { removedAt: new Date(), removedBy: by.id, removeReason: reason },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "document",
    entityId: id,
    action: "remove",
    before: { removed: false },
    after: { removed: true },
    reason,
  });
}

/** เปิดไฟล์ (ลง audit ว่าใครเปิด) สิทธิ์ดูต้องตรวจก่อนเรียก */
export async function open(
  tx: Tx,
  by: { id: string },
  id: string,
): Promise<{ fileName: string; mime: string; bytes: Uint8Array }> {
  const row = await tx.document.findUnique({ where: { id } });
  if (!row) throw new DocumentError("NOT_FOUND", `Document ${id} not found`);
  const bytes = await readStored(row.storageKey);
  await record(tx, {
    actorId: by.id,
    entityType: "document",
    entityId: id,
    action: "view",
    after: { ownerType: row.ownerType, ownerId: row.ownerId },
  });
  return { fileName: row.fileName, mime: row.mime, bytes };
}
