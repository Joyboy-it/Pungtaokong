import { BookOpen, Eye, FileText, Globe, Newspaper, Quote, Settings2, Handshake } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { CONTENT_KINDS, KIND_SPECS, SETTING_SPECS, siteContent } from "@/modules/site-content";
import type { ContentKind } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { NoAccess } from "./_components/NoAccess";
import styles from "./site.module.css";

export const metadata = { title: "เนื้อหาเว็บไซต์" };

const ICONS: Record<ContentKind, LucideIcon> = {
  projects: FileText,
  news: Newspaper,
  testimonials: Quote,
  sponsors: Handshake,
  books: BookOpen,
};

export default async function SiteHubPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess />;

  const { counts, settingDrafts } = await withTransaction(async (tx) => ({
    counts: await siteContent.contentCounts(tx, actor, CONTENT_KINDS),
    settingDrafts: (await siteContent.listSettingCards(tx, actor)).filter((card) => card.hasDraft).length,
  }));
  const canPublish = can(actor, "content.publish");

  return (
    <>
      <PageHead backHref="/app" title="เนื้อหาเว็บไซต์" description="จัดการข่าว โครงการ และหน้าแรกของเว็บสาธารณะ" />
      {can(actor, "content.manage") && !canPublish ? (
        <Banner tone="warning">บทบาทของคุณเขียนและแก้ฉบับร่างได้ ส่วนการเผยแพร่ต้องให้ผู้เผยแพร่อีกคนเป็นผู้กดเผยแพร่</Banner>
      ) : null}
      <div className={styles.actions}>
        <LinkButton href="/" variant="secondary" icon={Globe} newTab>
          เปิดหน้าแรกของเว็บ
        </LinkButton>
        <LinkButton href="/app/site/preview" variant="secondary" icon={Eye}>
          ดูตัวอย่างหน้าแรกฉบับร่าง
        </LinkButton>
      </div>
      <h2 className={styles.sectionTitle}>เนื้อหา</h2>
      <ul className={styles.hub}>
        {CONTENT_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          const spec = KIND_SPECS[kind];
          const count = counts[kind];
          return (
            <li key={kind}>
              <Link href={`/app/site/${kind}`} className={styles.hubCard}>
                <span className={styles.hubTitle}>
                  <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
                  {spec.label}
                </span>
                <span className={styles.hubText}>{spec.description}</span>
                <span className={styles.hubCount}>
                  แสดงอยู่ {count.published} รายการ ·{" "}
                  {count.pending > 0 ? `ฉบับร่าง ${count.pending} รายการ` : "ไม่มีรายการค้าง"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <h2 className={styles.sectionTitle}>หน้าเว็บ</h2>
      <ul className={styles.hub}>
        <li>
          <Link href="/app/site/settings" className={styles.hubCard}>
            <span className={styles.hubTitle}>
              <Settings2 size={28} strokeWidth={1.75} aria-hidden="true" />
              ตั้งค่าหน้าเว็บ
            </span>
            <span className={styles.hubText}>
              {Object.values(SETTING_SPECS)
                .map((card) => card.label)
                .join(" · ")}
            </span>
            <span className={styles.hubCount}>{settingDrafts > 0 ? `ฉบับร่าง ${settingDrafts} การ์ด` : "ไม่มีรายการค้าง"}</span>
          </Link>
        </li>
      </ul>
    </>
  );
}
