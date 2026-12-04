import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { SiteContentError } from "@/modules/site-content";

// ตัวช่วยของเส้นทางอัปโหลดหนังสือ เส้นทางเหล่านี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง

export type Failure = { ok: false; code: string; message: string };

export function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export const fail = (status: number, code: string, message: string): Response => reply(status, { ok: false, code, message } satisfies Failure);

/** ผู้ใช้ที่เข้าสู่ระบบแล้ว หรือคำตอบ 401 */
export async function authenticate(request: Request): Promise<Actor | Response> {
  try {
    return await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") return fail(401, "UNAUTHENTICATED", "กรุณาเข้าสู่ระบบอีกครั้ง");
    throw error;
  }
}

const hasThai = (text: string) => /[\u0E00-\u0E7F]/.test(text);

const STATUS: Record<string, number> = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  INVALID_STATE: 409,
  EMPTY: 400,
  TOO_LARGE: 413,
  INVALID_TYPE: 415,
  STORAGE_NOT_CONFIGURED: 500,
  STORAGE_FULL: 507,
  OFFSET_MISMATCH: 409,
  SAME_PERSON: 409,
};

const MESSAGES: Record<string, string> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์อัปโหลดหนังสือ",
  NOT_FOUND: "ไม่พบงานอัปโหลดนี้ อาจถูกยกเลิกหรือล้างไปแล้ว กรุณาเลือกไฟล์ใหม่",
  INVALID_INPUT: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกไฟล์ใหม่",
  INVALID_STATE: "สถานะของงานอัปโหลดเปลี่ยนไปแล้ว กรุณาเลือกไฟล์ใหม่",
  EMPTY: "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่",
  TOO_LARGE: "ไฟล์ใหญ่เกินกำหนด กรุณาเลือกไฟล์ที่เล็กกว่านี้",
  INVALID_TYPE: "ไฟล์นี้ไม่ใช่ PDF ที่ถูกต้องหรือไฟล์เสียหาย กรุณาเลือกไฟล์ใหม่",
  STORAGE_NOT_CONFIGURED: "ระบบยังไม่ได้ตั้งค่าที่เก็บไฟล์หนังสือ กรุณาแจ้งผู้ดูแลระบบ",
  STORAGE_FULL: "พื้นที่จัดเก็บไม่พอ กรุณาแจ้งผู้ดูแลระบบ",
  OFFSET_MISMATCH: "ลำดับการอัปโหลดไฟล์ไม่ตรงกัน กรุณาเลือกไฟล์เดิมเพื่ออัปโหลดต่อ",
};

/** ข้อผิดพลาดของโมดูล → คำตอบที่มีรหัสและข้อความไทย ข้อผิดพลาดอื่นเขียน log เฉพาะชื่อแล้วตอบ 500 ไม่เปิดเผยรายละเอียด */
export function failFrom(error: unknown): Response {
  if (error instanceof SiteContentError) {
    const status = STATUS[error.code] ?? 500;
    // ข้อความที่โมดูลเขียนเป็นไทยไว้แล้วบอกวิธีแก้ ใช้ตามนั้น ที่เหลือใช้ข้อความมาตรฐานของรหัส
    const message = hasThai(error.message) ? error.message : (MESSAGES[error.code] ?? MESSAGES.INVALID_INPUT);
    return fail(status, error.code, message);
  }
  console.error("book upload failed:", error instanceof Error ? error.name : "unknown error");
  return fail(500, "SERVER_ERROR", "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง");
}

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
