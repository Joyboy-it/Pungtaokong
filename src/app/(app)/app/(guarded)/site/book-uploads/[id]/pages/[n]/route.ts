import { withTransaction } from "@/lib/db";
import { MAX_MEDIA_BYTES, siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, isUuid, reply } from "../../../_lib";

/** ภาพเต็มและภาพย่อ ไฟล์ละไม่เกิน 5 MB รวมส่วนหัวของ multipart ไม่เกิน 0.5 MB */
const MAX_BODY_BYTES = 2 * MAX_MEDIA_BYTES + 512 * 1024;

/**
 * อัปโหลดหน้าหนังสือหนึ่งหน้า (multipart: full, thumb) ส่งซ้ำได้: หน้าที่มีแล้วตอบของเดิม ไม่สร้างภาพซ้ำ
 * สถานะ: 200 สำเร็จ, 400 ข้อมูลไม่ถูกต้อง, 401 ยังไม่เข้าสู่ระบบ, 403 ไม่มีสิทธิ์, 404 ไม่พบงาน, 409 งานปิดแล้ว, 413 ไฟล์ใหญ่เกิน
 */
export async function POST(request: Request, context: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  const pageNo = /^\d{1,4}$/.test(n) ? Number(n) : NaN;
  if (!isUuid(id) || !Number.isInteger(pageNo)) return fail(404, "NOT_FOUND", "ไม่พบงานอัปโหลดนี้");

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return fail(413, "TOO_LARGE", "ภาพของหน้านี้ใหญ่เกิน 5 MB");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "INVALID_INPUT", "ข้อมูลที่ส่งมาไม่ถูกต้อง");
  }
  const full = form.get("full");
  const thumb = form.get("thumb");
  if (!(full instanceof File) || !(thumb instanceof File)) return fail(400, "INVALID_INPUT", "ข้อมูลที่ส่งมาไม่ถูกต้อง");
  if (full.size > MAX_MEDIA_BYTES || thumb.size > MAX_MEDIA_BYTES) return fail(413, "TOO_LARGE", "ภาพของหน้านี้ใหญ่เกิน 5 MB");

  try {
    const files = { full: new Uint8Array(await full.arrayBuffer()), thumb: new Uint8Array(await thumb.arrayBuffer()) };
    const page = await withTransaction((tx) => siteContent.uploadBookPage(tx, actor, id, pageNo, files));
    return reply(200, { ok: true, page });
  } catch (error) {
    return failFrom(error);
  }
}
