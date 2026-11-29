import { withTransaction } from "@/lib/db";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { MAX_MEDIA_BYTES, SiteContentError, siteContent } from "@/modules/site-content";

/** ขนาดเนื้อหาที่รับได้: ไฟล์สูงสุด 5 MB รวมส่วนหัวของ multipart ไม่เกิน 0.5 MB */
const MAX_BODY_BYTES = MAX_MEDIA_BYTES + 512 * 1024;

const reply = (status: number, body: { ok: true; mediaId: string } | { ok: false; message: string }) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, message: string) => reply(status, { ok: false, message });

const MESSAGES: Record<string, string> = {
  EMPTY: "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่",
  TOO_LARGE: "ภาพใหญ่เกิน 5 MB กรุณาเลือกภาพที่เล็กกว่านี้",
  INVALID_TYPE: "รับเฉพาะภาพ JPG, PNG หรือ WebP",
  STORAGE_NOT_CONFIGURED: "ระบบยังไม่ได้ตั้งค่าที่เก็บภาพ กรุณาแจ้งผู้ดูแลระบบ",
};

/**
 * อัปโหลดภาพของเว็บสาธารณะ (multipart: file) เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * สถานะ: 200 สำเร็จ, 400 ข้อมูลไม่ถูกต้อง, 401 ยังไม่เข้าสู่ระบบ, 403 ไม่มีสิทธิ์, 413 ไฟล์ใหญ่เกิน
 */
export async function POST(request: Request) {
  let actor: Actor;
  try {
    actor = await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") return fail(401, "กรุณาเข้าสู่ระบบอีกครั้ง");
    throw error;
  }

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return fail(413, MESSAGES.TOO_LARGE);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกไฟล์ใหม่");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกไฟล์");
  if (file.size > MAX_MEDIA_BYTES) return fail(413, MESSAGES.TOO_LARGE);

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { id } = await withTransaction((tx) => siteContent.uploadMedia(tx, actor, { name: file.name, bytes }));
    return reply(200, { ok: true, mediaId: id });
  } catch (error) {
    if (error instanceof SiteContentError) {
      if (error.code === "FORBIDDEN") return fail(403, "คุณไม่มีสิทธิ์อัปโหลดภาพของเว็บ");
      if (error.code === "TOO_LARGE") return fail(413, MESSAGES.TOO_LARGE);
      const message = MESSAGES[error.code];
      if (message) return fail(error.code === "STORAGE_NOT_CONFIGURED" ? 500 : 400, message);
    }
    console.error("site media upload failed:", error instanceof Error ? error.name : "unknown error");
    return fail(500, "อัปโหลดภาพไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง");
  }
}
