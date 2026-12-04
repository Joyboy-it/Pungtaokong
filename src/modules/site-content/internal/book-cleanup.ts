import { prisma, withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { isPurgeable } from "../book-rules";
import { deleteStoredFiles, lockUpload, purgeUploadRows } from "./book-uploads";
import { SiteContentError } from "./errors";

// ล้างงานอัปโหลดหนังสือที่ค้าง ยกเลิก หรือถูกแทนที่ ตามนโยบายเก็บรักษาใน ADR 0015
// ลบแถวก่อนไฟล์เสมอ และไม่ลบภาพที่เนื้อหาใดยังอ้างถึง

export type CleanupResult = {
  /** งานที่ล้างแล้ว (dryRun = งานที่จะถูกล้าง) */
  purged: string[];
  /** งานที่เข้าเงื่อนไขแต่ข้ามเพราะมีเนื้อหาอ้างถึงภาพอยู่ */
  skipped: string[];
};

const BATCH = 200;

/** หนังสือหรือฉบับแก้ไขของหนังสืออ้างถึงงานนี้อยู่หรือไม่ */
async function sessionReferenced(tx: Pick<Tx, "siteBook">, id: string): Promise<boolean> {
  const found = await tx.siteBook.findFirst({
    where: { OR: [{ uploadId: id }, { draft: { path: ["uploadId"], equals: id } }] },
    select: { id: true },
  });
  return found !== null;
}

/**
 * ภาพชุดนี้มีเนื้อหาประเภทใดอ้างถึงหรือไม่: คอลัมน์ที่แสดงอยู่ และฉบับแก้ไข (JSON) ของทุกประเภท รวมค่าตั้งหน้าเว็บ
 * ตรวจเป็นชุดละ BATCH รหัส
 */
async function mediaReferenced(tx: Tx, mediaIds: string[]): Promise<boolean> {
  for (let start = 0; start < mediaIds.length; start += BATCH) {
    const batch = mediaIds.slice(start, start + BATCH);
    const csv = batch.join(",");
    const pattern = batch.join("|");
    const rows = await tx.$queryRaw<{ hit: number }[]>`
      SELECT 1 AS hit WHERE
        EXISTS (SELECT 1 FROM site_projects WHERE cover_media_id = ANY(string_to_array(${csv}, ',')::uuid[]) OR draft::text ~ ${pattern})
        OR EXISTS (SELECT 1 FROM site_news WHERE cover_media_id = ANY(string_to_array(${csv}, ',')::uuid[]) OR draft::text ~ ${pattern})
        OR EXISTS (SELECT 1 FROM site_sponsors WHERE logo_media_id = ANY(string_to_array(${csv}, ',')::uuid[]) OR draft::text ~ ${pattern})
        OR EXISTS (SELECT 1 FROM site_testimonials WHERE draft::text ~ ${pattern})
        OR EXISTS (SELECT 1 FROM site_settings WHERE value::text ~ ${pattern} OR draft::text ~ ${pattern})
        OR EXISTS (
          SELECT 1 FROM site_books
          WHERE page_media_ids && string_to_array(${csv}, ',')::uuid[]
            OR thumb_media_ids && string_to_array(${csv}, ',')::uuid[]
            OR draft::text ~ ${pattern}
        )
      LIMIT 1`;
    if (rows.length > 0) return true;
  }
  return false;
}

export async function cleanupBookUploads(actor: Actor, o: { now?: Date; dryRun?: boolean } = {}): Promise<CleanupResult> {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
  const now = o.now ?? new Date();
  const candidates = await prisma.siteBookUpload.findMany({
    where: { status: { in: ["uploading", "cancelled", "complete"] } },
    select: { id: true, status: true, updatedAt: true, completedAt: true, attachedAt: true },
  });

  const result: CleanupResult = { purged: [], skipped: [] };
  for (const candidate of candidates) {
    if (!isPurgeable(candidate, now, await sessionReferenced(prisma, candidate.id))) continue;
    if (o.dryRun) {
      result.purged.push(candidate.id);
      continue;
    }
    const files = await withTransaction(async (tx) => {
      await lockUpload(tx, candidate.id);
      // ตรวจซ้ำในธุรกรรม: อาจมีคนผูกงานนี้กับหนังสือหรืออัปโหลดต่อระหว่างที่รอคิว
      const fresh = await tx.siteBookUpload.findUnique({ where: { id: candidate.id }, include: { pages: true } });
      if (!fresh || !isPurgeable(fresh, now, await sessionReferenced(tx, fresh.id))) return null;
      const mediaIds = fresh.pages.flatMap((page) => [page.mediaId, page.thumbMediaId]);
      if (await mediaReferenced(tx, mediaIds)) return "skipped" as const;
      return purgeUploadRows(tx, actor.id, fresh.id, "retention policy");
    });
    if (files === null) continue;
    if (files === "skipped") {
      result.skipped.push(candidate.id);
      continue;
    }
    await deleteStoredFiles(files);
    result.purged.push(candidate.id);
  }
  return result;
}
