import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Globe,
  Handshake,
  Images,
  Landmark,
  Layers,
  Newspaper,
  Quote,
  Settings2,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { CONTENT_KINDS, KIND_SPECS, SETTING_SPECS, siteContent } from "@/modules/site-content";
import type { ContentKind } from "@/modules/site-content";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../guard";
import { NoAccess } from "./_components/NoAccess";
import type { HeaderTone } from "./_components/SitePageHeader";
import styles from "./site.module.css";

export const metadata = { title: "เนื้อหาเว็บไซต์" };

const KIND_META: Record<ContentKind, { icon: LucideIcon; tone: HeaderTone }> = {
  projects: { icon: FileText, tone: "emerald" },
  news: { icon: Newspaper, tone: "blue" },
  albums: { icon: Images, tone: "indigo" },
  products: { icon: ShoppingBag, tone: "brand" },
  testimonials: { icon: Quote, tone: "amber" },
  sponsors: { icon: Handshake, tone: "violet" },
  books: { icon: BookOpen, tone: "rose" },
};

export default async function SiteHubPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess />;

  const { counts, settingDrafts, aboutDraft, aboutPublished } = await withTransaction(async (tx) => {
    const cards = await siteContent.listSettingCards(tx, actor);
    const aboutCard = cards.find((card) => card.key === "about");
    return {
      counts: await siteContent.contentCounts(tx, actor, CONTENT_KINDS),
      settingDrafts: cards.filter((card) => card.key !== "about" && card.hasDraft).length,
      aboutDraft: Boolean(aboutCard?.hasDraft),
      aboutPublished: Boolean(aboutCard?.hasPublished),
    };
  });
  const canPublish = can(actor, "content.publish");

  const totalPublished = CONTENT_KINDS.reduce((sum, kind) => sum + counts[kind].published, 0);
  const totalPendingContent = CONTENT_KINDS.reduce((sum, kind) => sum + counts[kind].pending, 0);
  const totalPendingPages = settingDrafts + (aboutDraft ? 1 : 0);

  return (
    <>
      <section className={styles.heroBanner} aria-labelledby="site-hub-heading">
        <div className={styles.heroTop}>
          <div className={styles.heroTitleGroup}>
            <span className={styles.heroEyebrow}>
              <Sparkles size={14} strokeWidth={2.2} aria-hidden="true" />
              สตูดิโอจัดการเว็บไซต์สาธารณะ
            </span>
            <h1 id="site-hub-heading" className={styles.heroTitle}>
              เนื้อหาเว็บไซต์
            </h1>
            <p className={styles.heroSubtitle}>จัดการข่าว โครงการ หนังสือ หน้าเกี่ยวกับเรา และหน้าแรกของเว็บสาธารณะ</p>
          </div>
          <div className={styles.heroActions}>
            <LinkButton href="/app/site/preview" variant="secondary" icon={Eye}>
              ดูตัวอย่างหน้าแรกฉบับร่าง
            </LinkButton>
            <LinkButton href="/" variant="primary" icon={Globe} newTab>
              เปิดหน้าแรกของเว็บ
            </LinkButton>
          </div>
        </div>

        <div className={styles.kpiStrip}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiIcon} data-tone="emerald" aria-hidden="true">
              <CheckCircle2 size={20} strokeWidth={2} />
            </span>
            <div>
              <span className={styles.kpiValue}>{totalPublished}</span>
              <span className={styles.kpiLabel}>เนื้อหาที่แสดงอยู่บนเว็บ</span>
            </div>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiIcon} data-tone="amber" aria-hidden="true">
              <Clock size={20} strokeWidth={2} />
            </span>
            <div>
              <span className={styles.kpiValue}>{totalPendingContent}</span>
              <span className={styles.kpiLabel}>ฉบับร่างเนื้อหารอเผยแพร่</span>
            </div>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiIcon} data-tone="indigo" aria-hidden="true">
              <Layers size={20} strokeWidth={2} />
            </span>
            <div>
              <span className={styles.kpiValue}>{totalPendingPages}</span>
              <span className={styles.kpiLabel}>การ์ดตั้งค่า/หน้าเว็บที่รอเผยแพร่</span>
            </div>
          </div>
        </div>
      </section>

      {can(actor, "content.manage") && !canPublish ? (
        <div className={styles.banner}>
          <Banner tone="warning">บทบาทของคุณเขียนและแก้ฉบับร่างได้ ส่วนการเผยแพร่ต้องให้ผู้เผยแพร่อีกคนเป็นผู้กดเผยแพร่</Banner>
        </div>
      ) : null}

      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>เนื้อหา</h2>
        <p className={styles.sectionHint}>เลือกหมวดหมู่เพื่อสร้าง แก้ไข หรือเผยแพร่รายการ</p>
      </div>
      <ul className={styles.hub}>
        {CONTENT_KINDS.map((kind) => {
          const { icon: Icon, tone } = KIND_META[kind];
          const spec = KIND_SPECS[kind];
          const count = counts[kind];
          return (
            <li key={kind}>
              <Link href={`/app/site/${kind}`} className={styles.hubCard}>
                <div className={styles.hubCardTop}>
                  <span className={styles.hubIconWrap} data-tone={tone} aria-hidden="true">
                    <Icon size={22} strokeWidth={1.9} />
                  </span>
                  <ArrowRight size={18} strokeWidth={2} className={styles.hubArrow} aria-hidden="true" />
                </div>
                <span className={styles.hubTitle}>{spec.label}</span>
                <span className={styles.hubText}>{spec.description}</span>
                <span className={styles.hubCount} data-pending={count.pending > 0 ? "true" : undefined}>
                  <span
                    className={styles.statusDot}
                    data-tone={count.pending > 0 ? "amber" : count.published > 0 ? "emerald" : undefined}
                    aria-hidden="true"
                  />
                  <span>
                    แสดงอยู่ {count.published} รายการ ·{" "}
                    {count.pending > 0 ? `ฉบับร่าง ${count.pending} รายการ` : "ไม่มีรายการค้าง"}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>หน้าเว็บ</h2>
        <p className={styles.sectionHint}>ปรับแต่งโครงสร้าง ข้อมูลมูลนิธิ และส่วนประกอบหลักของเว็บไซต์</p>
      </div>
      <ul className={styles.hubPages}>
        <li>
          <Link href="/app/site/about" className={styles.hubCard}>
            <div className={styles.hubCardTop}>
              <span className={styles.hubIconWrap} data-tone="brand" aria-hidden="true">
                <Landmark size={22} strokeWidth={1.9} />
              </span>
              <ArrowRight size={18} strokeWidth={2} className={styles.hubArrow} aria-hidden="true" />
            </div>
            <span className={styles.hubTitle}>หน้าเกี่ยวกับเรา</span>
            <span className={styles.hubText}>ประวัติและไทม์ไลน์ · วิสัยทัศน์และพันธกิจ · คณะกรรมการ · ทำเนียบ · ใบอนุญาตและการจดทะเบียน</span>
            <span className={styles.hubCount} data-pending={aboutDraft ? "true" : undefined}>
              <span
                className={styles.statusDot}
                data-tone={aboutDraft ? "amber" : aboutPublished ? "emerald" : undefined}
                aria-hidden="true"
              />
              <span>
                {aboutDraft ? "มีฉบับร่างรอเผยแพร่" : aboutPublished ? "แสดงอยู่ · ไม่มีรายการค้าง" : "ยังไม่เคยตั้งค่า"}
              </span>
            </span>
          </Link>
        </li>
        <li>
          <Link href="/app/site/settings" className={styles.hubCard}>
            <div className={styles.hubCardTop}>
              <span className={styles.hubIconWrap} data-tone="indigo" aria-hidden="true">
                <Settings2 size={22} strokeWidth={1.9} />
              </span>
              <ArrowRight size={18} strokeWidth={2} className={styles.hubArrow} aria-hidden="true" />
            </div>
            <span className={styles.hubTitle}>ตั้งค่าหน้าเว็บ</span>
            <span className={styles.hubText}>
              {Object.entries(SETTING_SPECS)
                .filter(([key]) => key !== "about")
                .map(([, card]) => card.label)
                .join(" · ")}
            </span>
            <span className={styles.hubCount} data-pending={settingDrafts > 0 ? "true" : undefined}>
              <span className={styles.statusDot} data-tone={settingDrafts > 0 ? "amber" : "emerald"} aria-hidden="true" />
              <span>{settingDrafts > 0 ? `ฉบับร่าง ${settingDrafts} การ์ด` : "ไม่มีรายการค้าง"}</span>
            </span>
          </Link>
        </li>
      </ul>
    </>
  );
}
