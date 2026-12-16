import { AboutView } from "@/app/(public)/(site)/about/_components/AboutView";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { siteContent } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { NoAccess } from "../../_components/NoAccess";
import styles from "../_components/about-admin.module.css";

export const metadata = { title: "ตัวอย่างหน้าเกี่ยวกับเราฉบับร่าง" };

/** ตัวอย่างหน้า /about จากฉบับร่าง (ไม่ใช่ฉบับที่เว็บแสดง) อ่านอย่างเดียว ไม่แคช ไม่เขียนข้อมูล */
export default async function SiteAboutPreviewPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    return <NoAccess backHref="/app/site/about" title="ตัวอย่างหน้าเกี่ยวกับเราฉบับร่าง" />;
  }

  const settings = await withTransaction((tx) => siteContent.getDraftSettings(tx, actor));
  const config = resolveConfig(settings, { mediaBase: "/app/site/media" });

  return (
    <>
      <PageHead
        backHref="/app/site/about"
        title="ตัวอย่างหน้าเกี่ยวกับเราฉบับร่าง"
        description="แสดงผลหน้าเกี่ยวกับเราตามฉบับร่างล่าสุด หากยังไม่มีฉบับร่างจะแสดงฉบับที่เว็บใช้อยู่"
      />
      <Banner tone="warning">ตัวอย่างฉบับร่าง ยังไม่แสดงบนเว็บ ต้องมีผู้เผยแพร่อีกคนตรวจและกดเผยแพร่ก่อน</Banner>
      <div className={styles.previewFrame}>
        <AboutView about={config.about} mediaBase="/app/site/media" />
      </div>
    </>
  );
}
