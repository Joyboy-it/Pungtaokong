// กติกาของหนังสือ/วารสารที่ใช้ทั้งฝั่งเซิร์ฟเวอร์และฝั่งผู้ใช้ (ADR 0015) ไฟล์นี้ไม่พึ่งฐานข้อมูลหรือระบบไฟล์

import { z } from "zod";

// ตรวจหัวไฟล์และท้ายไฟล์ PDF ด้วยฟังก์ชันชุดเดียวกันทั้งสองฝั่ง (sniff.ts ไม่พึ่งฐานข้อมูล)
export { hasPdfEof, hasPdfHeader } from "./internal/sniff";

export const MAX_BOOK_PAGES = 1000;
/** ต้นฉบับ PDF ใหญ่สุด 1 GB (ตรงกับ CHECK ของ site_book_uploads) */
export const MAX_BOOK_SOURCE_BYTES = 1024 * 1024 * 1024;
/** ขนาดชิ้นของต้นฉบับที่ส่งต่อครั้ง */
export const SOURCE_CHUNK_BYTES = 8 * 1024 * 1024;
/** ด้านยาวของภาพหน้าเต็มและภาพย่อ (พิกเซล) */
export const PAGE_FULL_EDGE = 1600;
export const PAGE_THUMB_EDGE = 320;
/** ประมาณการพื้นที่ของภาพต่อหน้า ใช้ตรวจพื้นที่ว่างก่อนเริ่ม */
export const ESTIMATED_PAGE_BYTES = 500 * 1024;
/** พื้นที่ว่างที่ต้องเหลือไว้หลังเก็บหนังสือ */
export const STORAGE_RESERVE_BYTES = 2 * 1024 * 1024 * 1024;
/** หน้า PDF ที่ด้านใดยาวเกินนี้ (หน่วย pt) ถือว่าผิดปกติ */
export const MAX_PAGE_POINTS = 14400;
/** เวลาสูงสุดต่อหนึ่งหน้าตอนแปลงในเบราว์เซอร์ */
export const PAGE_TIMEOUT_MS = 60_000;
/** ถ้าหน้าหมดเวลาติดกันเท่านี้ ให้หยุดและแจ้งว่าไฟล์มีปัญหา */
export const MAX_CONSECUTIVE_TIMEOUTS = 3;

/** ระยะเก็บรักษา (วัน) ดู ADR 0015 */
export const RETENTION_DAYS = { abandoned: 7, unattached: 30, replaced: 90 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** ลายนิ้วมือของไฟล์: ขนาด:เวลาแก้:SHA-256 ของ 1 MB แรกและท้าย:จำนวนหน้า */
export const FINGERPRINT_PATTERN = /^\d{1,12}:\d{1,16}:[0-9a-f]{64}:\d{1,4}$/;

export const uploadInputSchema = z.object({
  fileName: z.string().trim().min(1, "ไม่พบชื่อไฟล์").max(200, "ชื่อไฟล์ยาวเกิน 200 ตัวอักษร"),
  fileSize: z
    .number()
    .int("ขนาดไฟล์ไม่ถูกต้อง")
    .min(1, "ไฟล์ว่างเปล่า")
    .max(MAX_BOOK_SOURCE_BYTES, "ไฟล์ใหญ่เกิน 1 GB"),
  pageCount: z
    .number()
    .int("จำนวนหน้าไม่ถูกต้อง")
    .min(1, "ไม่พบหน้าในไฟล์")
    .max(MAX_BOOK_PAGES, `หนังสือมีเกิน ${MAX_BOOK_PAGES.toLocaleString("en-US")} หน้า`),
  pageWidth: z.number().int().min(1).max(10000),
  pageHeight: z.number().int().min(1).max(10000),
  fingerprint: z.string().regex(FINGERPRINT_PATTERN, "ลายนิ้วมือของไฟล์ไม่ถูกต้อง"),
});
export type UploadInput = z.infer<typeof uploadInputSchema>;

/** พื้นที่ว่างขั้นต่ำที่ต้องมีก่อนรับไฟล์: ต้นฉบับที่ยังไม่ได้รับ + ภาพทุกหน้า + พื้นที่สำรอง */
export function requiredFreeBytes(remainingSourceBytes: number, pageCount: number): number {
  return remainingSourceBytes + pageCount * ESTIMATED_PAGE_BYTES + STORAGE_RESERVE_BYTES;
}

export function hasEnoughSpace(freeBytes: number, requiredBytes: number): boolean {
  return Number.isFinite(freeBytes) && freeBytes >= requiredBytes;
}

export type ChunkVerdict = "append" | "duplicate" | "mismatch" | "overflow";

/**
 * ชิ้นของต้นฉบับ: รับเฉพาะชิ้นที่ offset ตรงกับจำนวนไบต์ที่รับแล้ว
 * ชิ้นที่รับไปแล้ว (ส่งซ้ำ) ตอบสถานะปัจจุบัน ชิ้นที่ข้ามไปหรือเกินขนาดไฟล์ปฏิเสธ
 */
export function checkChunk(received: number, fileSize: number, offset: number, length: number): ChunkVerdict {
  if (!Number.isInteger(offset) || offset < 0 || length <= 0) return "mismatch";
  if (offset + length > fileSize) return "overflow";
  if (offset === received) return "append";
  if (offset + length <= received) return "duplicate";
  return "mismatch";
}

export type SessionForPurge = {
  status: string;
  updatedAt: Date;
  completedAt: Date | null;
  attachedAt: Date | null;
};

/** ตามนโยบายเก็บรักษาใน ADR 0015 (referenced = มีหนังสือหรือฉบับแก้ไขอ้างถึงอยู่ ห้ามล้าง) */
export function isPurgeable(session: SessionForPurge, now: Date, referenced: boolean): boolean {
  if (referenced) return false;
  const age = (from: Date) => (now.getTime() - from.getTime()) / DAY_MS;
  switch (session.status) {
    case "cancelled":
      return true;
    case "uploading":
      return age(session.updatedAt) > RETENTION_DAYS.abandoned;
    case "complete":
      if (session.attachedAt) return age(session.updatedAt) > RETENTION_DAYS.replaced;
      return age(session.completedAt ?? session.updatedAt) > RETENTION_DAYS.unattached;
    default:
      return false;
  }
}
