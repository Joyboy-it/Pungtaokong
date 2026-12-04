import { siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, isUuid, reply } from "../../_lib";

/** ปิดงานอัปโหลด: ตรวจว่าครบทุกหน้าและต้นฉบับเป็น PDF ที่ครบ (ไฟล์ใหญ่อาจใช้เวลาหลายวินาทีเพราะคำนวณ SHA-256) */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  if (!isUuid(id)) return fail(404, "NOT_FOUND", "ไม่พบงานอัปโหลดนี้");
  try {
    const upload = await siteContent.finishBookUpload(actor, id);
    return reply(200, { ok: true, upload });
  } catch (error) {
    return failFrom(error);
  }
}
