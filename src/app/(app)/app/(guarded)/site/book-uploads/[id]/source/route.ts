import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { withTransaction } from "@/lib/db";
import { SOURCE_CHUNK_BYTES, SiteContentError, siteContent } from "@/modules/site-content";
import { authenticate, fail, failFrom, isUuid, reply } from "../../_lib";

/**
 * รับชิ้นของต้นฉบับ PDF (ไบต์ดิบ ?offset=ตำแหน่งเริ่ม) ชิ้นละไม่เกิน 8 MB รับเฉพาะชิ้นที่ต่อจากไบต์ที่ได้แล้ว
 * ชิ้นที่ได้แล้วส่งซ้ำได้ ถ้าชิ้นแรกไม่ใช่ PDF จะยกเลิกงานและล้างทันที
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  const offsetText = new URL(request.url).searchParams.get("offset") ?? "";
  const offset = /^\d{1,12}$/.test(offsetText) ? Number(offsetText) : NaN;
  if (!isUuid(id) || !Number.isSafeInteger(offset)) return fail(400, "INVALID_INPUT", "ข้อมูลที่ส่งมาไม่ถูกต้อง");

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > SOURCE_CHUNK_BYTES) return fail(413, "TOO_LARGE", "ชิ้นข้อมูลใหญ่เกิน 8 MB");

  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    const upload = await withTransaction((tx) => siteContent.appendBookSource(tx, actor, id, offset, bytes));
    return reply(200, { ok: true, upload });
  } catch (error) {
    if (error instanceof SiteContentError && error.code === "INVALID_TYPE" && offset === 0) {
      // ไม่ใช่ PDF: ยกเลิกงานและล้างภาพที่ส่งมาแล้วทันที ไม่ปล่อยค้าง
      try {
        const files = await withTransaction((tx) => siteContent.cancelBookUpload(tx, actor, id));
        await siteContent.deleteBookFiles(files);
      } catch (cleanupError) {
        console.error("book upload cleanup failed:", cleanupError instanceof Error ? cleanupError.name : "unknown error");
      }
    }
    return failFrom(error);
  }
}

/** ดาวน์โหลดต้นฉบับ PDF (เจ้าหน้าที่ที่มีสิทธิ์เนื้อหาเท่านั้น ลง audit) ส่งเป็นไฟล์แนบ ไม่เปิดในหน้าเว็บ */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await authenticate(request);
  if (actor instanceof Response) return actor;
  if (!isUuid(id)) return fail(404, "NOT_FOUND", "ไม่พบไฟล์นี้");
  try {
    const source = await withTransaction((tx) => siteContent.openBookSource(tx, actor, id));
    const stream = Readable.toWeb(createReadStream(source.path)) as ReadableStream;
    return new Response(stream, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/pdf",
        "Content-Length": String(source.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(source.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    if (error instanceof SiteContentError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) {
      return fail(404, "NOT_FOUND", "ไม่พบไฟล์นี้");
    }
    return failFrom(error);
  }
}
