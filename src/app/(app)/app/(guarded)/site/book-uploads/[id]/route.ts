import { withTransaction } from "@/lib/db";
import { siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, isUuid, reply } from "../_lib";

/** สถานะงานอัปโหลดของตัวเอง (ใช้ตรวจว่างานที่ค้างยังอยู่หลังรีเฟรช) */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  if (!isUuid(id)) return fail(404, "NOT_FOUND", "ไม่พบงานอัปโหลดนี้");
  try {
    const upload = await withTransaction((tx) => siteContent.getBookUploadState(tx, actor, id));
    return reply(200, { ok: true, upload });
  } catch (error) {
    return failFrom(error);
  }
}
