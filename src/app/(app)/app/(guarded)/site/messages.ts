import { SiteContentError } from "@/modules/site-content";
import type { SiteContentErrorCode } from "@/modules/site-content";

const MESSAGES: Record<Exclude<SiteContentErrorCode, "INVALID_INPUT">, string> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ",
  NOT_FOUND: "ไม่พบรายการนี้ อาจถูกเปลี่ยนแปลงไปแล้ว กรุณากลับไปที่รายการแล้วลองอีกครั้ง",
  SAME_PERSON: "คุณเป็นผู้แก้ไขล่าสุดของรายการนี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนเป็นผู้ตรวจและเผยแพร่",
  INVALID_STATE: "สถานะของรายการเปลี่ยนไปแล้ว กรุณารีเฟรชหน้าแล้วตรวจสอบอีกครั้ง",
  EMPTY: "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่",
  TOO_LARGE: "ภาพใหญ่เกิน 5 MB กรุณาเลือกภาพที่เล็กกว่านี้",
  INVALID_TYPE: "รับเฉพาะภาพ JPG, PNG หรือ WebP",
  STORAGE_NOT_CONFIGURED: "ระบบยังไม่ได้ตั้งค่าที่เก็บภาพ กรุณาแจ้งผู้ดูแลระบบ",
  STORAGE_FULL: "พื้นที่จัดเก็บไม่พอ กรุณาแจ้งผู้ดูแลระบบ",
  OFFSET_MISMATCH: "ลำดับการอัปโหลดไฟล์ไม่ตรงกัน กรุณาเลือกไฟล์เดิมเพื่ออัปโหลดต่อ",
};

/** ข้อความไทยของข้อผิดพลาดจากโมดูลเนื้อหาเว็บ (คืน null ถ้าไม่ใช่ข้อผิดพลาดของโมดูลนี้) */
export function siteContentErrorMessage(error: unknown): string | null {
  if (!(error instanceof SiteContentError)) return null;
  // ข้อความของ INVALID_INPUT เขียนเป็นภาษาไทยที่บอกวิธีแก้ไว้แล้วในขั้นตรวจข้อมูล
  return error.code === "INVALID_INPUT" ? error.message : MESSAGES[error.code];
}
