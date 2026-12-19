import { Eye, Globe } from "lucide-react";
import { Hero, NoticeBar } from "@/app/(public)/(site)/_components/HomeSections";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { siteContent } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { NoAccess } from "../_components/NoAccess";
import { SitePageHeader } from "../_components/SitePageHeader";
import styles from "../site.module.css";

export const metadata = { title: "ตัวอย่างหน้าแรกฉบับร่าง" };

/** ตัวอย่างแถบประกาศและส่วนต้อนรับจากฉบับร่าง (ไม่ใช่ฉบับที่เว็บแสดง) อ่านอย่างเดียว ไม่แคช ไม่เขียนข้อมูล */
export default async function SitePreviewPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref="/app/site" title="ตัวอย่างหน้าแรกฉบับร่าง" />;

  const settings = await withTransaction((tx) => siteContent.getDraftSettings(tx, actor));
  // รูปที่ยังเป็นฉบับร่างเปิดผ่าน /media ของสาธารณะไม่ได้ จึงใช้เส้นทางที่เฉพาะเจ้าหน้าที่เห็น
  const config = resolveConfig(settings, { mediaBase: "/app/site/media" });

  return (
    <>
      <SitePageHeader
        backHref="/app/site"
        backLabel="ภาพรวมเว็บไซต์"
        title="ตัวอย่างหน้าแรกฉบับร่าง"
        description="แสดงแถบประกาศและส่วนต้อนรับตามฉบับร่างล่าสุด การ์ดที่ยังไม่มีฉบับร่างจะแสดงฉบับที่เว็บใช้อยู่"
        icon={Eye}
        tone="amber"
        actions={
          <LinkButton href="/" variant="secondary" icon={Globe} newTab>
            เปิดหน้าจริง
          </LinkButton>
        }
      />
      <Banner tone="warning">ตัวอย่างฉบับร่าง ยังไม่แสดงบนเว็บ ต้องมีผู้เผยแพร่ตรวจและกดเผยแพร่ก่อน</Banner>
      <div className={styles.previewBrowser}>
        <div className={styles.previewChrome} aria-hidden="true">
          <span className={styles.previewDots}>
            <span className={styles.previewDot} />
            <span className={styles.previewDot} />
            <span className={styles.previewDot} />
          </span>
          <span className={styles.previewUrlBar}>
            <Globe size={13} strokeWidth={2} />
            เว็บไซต์สาธารณะ / หน้าแรก (ฉบับร่าง)
          </span>
          <span className={styles.badge} data-status="draft">
            โหมดตัวอย่าง
          </span>
        </div>
        <div className={styles.previewBody}>
          <NoticeBar notice={config.notice} />
          <Hero hero={config.hero} />
        </div>
      </div>
    </>
  );
}
