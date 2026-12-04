/**
 * ล้างงานอัปโหลดหนังสือที่ค้าง ยกเลิก หรือถูกแทนที่ ตามนโยบายใน ADR 0015
 * รัน: npm run site:cleanup-book-uploads -- <ชื่อบัญชีที่มีสิทธิ์ content.manage> [--dry-run]
 * --dry-run แสดงรายการที่จะถูกล้างโดยไม่ลบอะไร (ใช้ดูก่อนรันจริง) ล้างผ่านฟังก์ชันของโมดูลและลง audit เหมือนการยกเลิกในหน้าเว็บ
 */
import { prisma, withTransaction } from "../src/lib/db";
import { loadEnvFile } from "../src/lib/env";
import { resolveActor } from "../src/modules/identity";
import { siteContent } from "../src/modules/site-content";

async function main() {
  loadEnvFile(".env.local");
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const username = args.find((arg) => !arg.startsWith("--"));
  if (!username) throw new Error("ระบุชื่อบัญชีที่มีสิทธิ์ content.manage เช่น npm run site:cleanup-book-uploads -- qaadmin --dry-run");
  if (!process.env.SITE_MEDIA_DIR?.trim() || !process.env.SITE_BOOK_SOURCE_DIR?.trim()) {
    throw new Error("ยังไม่ได้ตั้ง SITE_MEDIA_DIR และ SITE_BOOK_SOURCE_DIR ในไฟล์ .env.local ดูตัวอย่างใน .env.example");
  }
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (!user) throw new Error(`ไม่พบบัญชี ${username}`);
  const actor = await withTransaction((tx) => resolveActor(tx, user.id));

  const result = await siteContent.cleanupBookUploads(actor, { dryRun });
  console.log(`${dryRun ? "จะล้าง" : "ล้างแล้ว"} ${result.purged.length} งาน ข้าม ${result.skipped.length} งาน (ยังมีเนื้อหาอ้างถึงภาพ)`);
  for (const id of result.purged) console.log(`  ${dryRun ? "จะล้าง" : "ล้าง"} ${id}`);
  for (const id of result.skipped) console.log(`  ข้าม ${id}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
