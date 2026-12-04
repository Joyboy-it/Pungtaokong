import { withTransaction } from "@/lib/db";
import { siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, reply } from "./_lib";

/**
 * สร้างงานอัปโหลดหนังสือ หรือต่องานเดิมของไฟล์เดียวกัน (JSON: fileName, fileSize, pageCount, pageWidth, pageHeight, fingerprint)
 * ตอบสถานะงานพร้อมเลขหน้าที่ทำเสร็จแล้วและจำนวนไบต์ของต้นฉบับที่รับแล้ว
 */
export async function POST(request: Request) {
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "INVALID_INPUT", "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกไฟล์ใหม่");
  }
  try {
    const upload = await withTransaction((tx) => siteContent.createOrResumeBookUpload(tx, actor, body));
    return reply(200, { ok: true, upload });
  } catch (error) {
    return failFrom(error);
  }
}
