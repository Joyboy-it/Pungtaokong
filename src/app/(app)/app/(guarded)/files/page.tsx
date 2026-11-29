import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { documents } from "@/modules/documents";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { canSeeIncome } from "../auction/access";
import { thaiDay } from "../format";
import { groupCatalog } from "./group";
import styles from "./files.module.css";

const EXPENSE_VIEW = ["record.create", "record.review", "record.approve", "record.post", "report.view", "audit.view"] as const;

const SECTION_TITLE = { income: "รายรับ", expense: "รายจ่าย" } as const;

export default async function FilesPage() {
  const actor = await requirePageActor();
  const allowed = canSeeIncome(actor) || EXPENSE_VIEW.some((permission) => can(actor, permission));
  if (!allowed) {
    return (
      <>
        <PageHead backHref="/app" title="ไฟล์แนบ" description="ไฟล์อยู่กับรายการ และเปิดดูจากหน้านี้ได้" />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูไฟล์แนบ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const items = await withTransaction((tx) => documents.catalog(tx, actor));
  const sections = groupCatalog(items);

  return (
    <>
      <PageHead backHref="/app" title="ไฟล์แนบ" description="ไฟล์อยู่กับรายการ และเปิดดูจากหน้านี้ได้" />
      {sections.length === 0 ? (
        <p className={styles.empty}>ยังไม่มีไฟล์แนบ</p>
      ) : (
        sections.map((section) => (
          <section key={section.section} className={styles.section} aria-labelledby={`files-${section.section}`}>
            <h2 id={`files-${section.section}`}>{SECTION_TITLE[section.section]}</h2>
            {section.groups.map((group) => (
              <div key={group.category} className={styles.group}>
                <h3>{group.category}</h3>
                <ul>
                  {group.items.map((file) => (
                    <li key={file.id}>
                      <Link href={file.href}>{file.fileName}</Link>
                      <span>{thaiDay(bangkokDate(file.uploadedAt))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))
      )}
    </>
  );
}
