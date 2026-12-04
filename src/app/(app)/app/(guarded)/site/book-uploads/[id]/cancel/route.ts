import { withTransaction } from "@/lib/db";
import { siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, isUuid, reply } from "../../_lib";

/** ยกเลิกงานที่ยังอัปโหลดอยู่: ล้างหน้าและต้นฉบับที่ส่งมาแล้วทันที (งานที่เสร็จแล้วยกเลิกไม่ได้) */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  if (!isUuid(id)) return fail(404, "NOT_FOUND", "ไม่พบงานอัปโหลดนี้");
  try {
    const files = await withTransaction((tx) => siteContent.cancelBookUpload(tx, actor, id));
    await siteContent.deleteBookFiles(files);
    return reply(200, { ok: true });
  } catch (error) {
    return failFrom(error);
  }
}
