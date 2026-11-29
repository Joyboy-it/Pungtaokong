import { FileText, Megaphone, Newspaper, Quote, Settings2, Handshake } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { CONTENT_KINDS, KIND_SPECS, SETTING_SPECS, siteContent } from "@/modules/site-content";
import type { ContentKind } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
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
  announcements: Megaphone,
};

export default async function SiteHubPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess />;

  const { pending, settingDrafts } = await withTransaction(async (tx) => ({
    pending: await siteContent.pendingCounts(tx, actor, CONTENT_KINDS),
    settingDrafts: (await siteContent.listSettingCards(tx, actor)).filter((card) => card.hasDraft).length,
  }));
  const canPublish = can(actor, "content.publish");

  return (
    <>
      <PageHead backHref="/app" title="เนื้อหาเว็บไซต์" description="จัดการข่าว โครงการ บอร์ดประกาศ และหน้าแรกของเว็บสาธารณะ" />
      {can(actor, "content.manage") && !canPublish ? (
        <Banner tone="warning">บทบาทของคุณเขียนและแก้ฉบับร่างได้ ส่วนการเผยแพร่ต้องให้ผู้เผยแพร่อีกคนเป็นผู้กดเผยแพร่</Banner>
      ) : null}
      <ul className={styles.hub}>
        {CONTENT_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          const spec = KIND_SPECS[kind];
          return (
            <li key={kind}>
              <Link href={`/app/site/${kind}`} className={styles.hubCard}>
                <span className={styles.hubTitle}>
                  <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
                  {spec.label}
                </span>
                <span className={styles.hubText}>{spec.description}</span>
                <span className={styles.hubCount}>
                  {pending[kind] > 0 ? `${spec.reviewQueue ? "รอตรวจ" : "ฉบับร่าง"} ${pending[kind]} รายการ` : "ไม่มีรายการค้าง"}
                </span>
              </Link>
            </li>
          );
        })}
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
