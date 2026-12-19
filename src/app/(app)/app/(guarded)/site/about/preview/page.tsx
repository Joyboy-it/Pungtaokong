import { Eye, Globe } from "lucide-react";
import { AboutView } from "@/app/(public)/(site)/about/_components/AboutView";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { siteContent } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { NoAccess } from "../../_components/NoAccess";
import { SitePageHeader } from "../../_components/SitePageHeader";
import siteStyles from "../../site.module.css";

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
      <SitePageHeader
        backHref="/app/site/about"
        backLabel="กลับหน้าจัดการเกี่ยวกับเรา"
        title="ตัวอย่างหน้าเกี่ยวกับเราฉบับร่าง"
        description="แสดงผลหน้าเกี่ยวกับเราตามฉบับร่างล่าสุด หากยังไม่มีฉบับร่างจะแสดงฉบับที่เว็บใช้อยู่"
        icon={Eye}
        tone="amber"
        actions={
          <LinkButton href="/about" variant="secondary" icon={Globe} newTab>
            เปิดหน้าจริง
          </LinkButton>
        }
      />
      <Banner tone="warning">ตัวอย่างฉบับร่าง ยังไม่แสดงบนเว็บ ต้องมีผู้เผยแพร่อีกคนตรวจและกดเผยแพร่ก่อน</Banner>
      <div className={siteStyles.previewBrowser}>
        <div className={siteStyles.previewChrome} aria-hidden="true">
          <span className={siteStyles.previewDots}>
            <span className={siteStyles.previewDot} />
            <span className={siteStyles.previewDot} />
            <span className={siteStyles.previewDot} />
          </span>
          <span className={siteStyles.previewUrlBar}>
            <Globe size={13} strokeWidth={2} />
            เว็บไซต์สาธารณะ /about (ฉบับร่าง)
          </span>
          <span className={siteStyles.badge} data-status="draft">
            โหมดตัวอย่าง
          </span>
        </div>
        <div className={siteStyles.previewBody}>
          <AboutView about={config.about} mediaBase="/app/site/media" />
        </div>
      </div>
    </>
  );
}
