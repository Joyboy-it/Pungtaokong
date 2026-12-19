import type { ReactNode } from "react";
import { can } from "@/modules/identity";
import { requirePageActor } from "../../guard";
import { SiteStudioNav } from "./_components/SiteStudioNav";
import styles from "./_components/studio.module.css";

/** โครงสตูดิโอจัดการเว็บไซต์ใต้ /app/site แยกจากหน้าบัญชีหลักเพื่อให้ทำงานเนื้อหาได้ต่อเนื่อง */
export default async function SiteStudioLayout({ children }: { children: ReactNode }) {
  const actor = await requirePageActor();
  const hasAccess = can(actor, "content.manage") || can(actor, "content.publish");

  if (!hasAccess) return <>{children}</>;

  return (
    <div className={styles.studio}>
      <SiteStudioNav />
      <div className={styles.content}>{children}</div>
    </div>
  );
}
