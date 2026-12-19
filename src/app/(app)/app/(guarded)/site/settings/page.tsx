import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  FileEdit,
  Globe,
  HeartHandshake,
  Image as ImageIcon,
  Landmark,
  Megaphone,
  Phone,
  Settings2,
  Share2,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { SETTING_SPECS, siteContent } from "@/modules/site-content";
import type { SettingKey } from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { NoAccess } from "../_components/NoAccess";
import { SettingCardForm } from "../_components/SettingCardForm";
import { SitePageHeader } from "../_components/SitePageHeader";
import styles from "../site.module.css";

export const metadata = { title: "ตั้งค่าหน้าเว็บ" };

const SETTING_ICONS: Record<SettingKey, LucideIcon> = {
  identity: Building2,
  notice: Megaphone,
  hero: Sparkles,
  homeBand: ImageIcon,
  facebook: Share2,
  stats: BarChart3,
  contact: Phone,
  social: Globe,
  about: Landmark,
  donate: HeartHandshake,
};

export default async function SiteSettingsPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref="/app/site" title="ตั้งค่าหน้าเว็บ" />;

  const { cards, names } = await withTransaction(async (tx) => {
    const cards = await siteContent.listSettingCards(tx, actor);
    return { cards, names: await displayNames(tx, cards.flatMap((card) => (card.authorId ? [card.authorId] : []))) };
  });

  const draftCount = cards.filter((card) => card.hasDraft).length;
  const publishedCount = cards.filter((card) => card.hasPublished).length;

  return (
    <>
      <SitePageHeader
        backHref="/app/site"
        backLabel="ภาพรวมเว็บไซต์"
        title="ตั้งค่าหน้าเว็บ"
        description="แต่ละการ์ดบันทึกเป็นฉบับร่างก่อน แล้วผู้เผยแพร่อีกคนตรวจและเผยแพร่ ระหว่างนั้นเว็บยังแสดงฉบับเดิม"
        icon={Settings2}
        tone="indigo"
        actions={
          draftCount > 0 ? (
            <LinkButton href="/app/site/preview" variant="secondary" icon={Eye}>
              ดูตัวอย่างหน้าแรก
            </LinkButton>
          ) : undefined
        }
      />

      <div className={styles.settingsSummaryBar}>
        <div className={styles.settingsStats}>
          <span>
            ทั้งหมด <strong>{cards.length}</strong> หมวดตั้งค่า
          </span>
          <span>·</span>
          <span>
            แสดงอยู่แล้ว <strong>{publishedCount}</strong> หมวด
          </span>
          <span>·</span>
          <span>
            ฉบับร่างรอเผยแพร่ <strong>{draftCount}</strong> การ์ด
          </span>
        </div>
      </div>

      <ul className={styles.cards}>
        {cards.map((card) => {
          const spec = SETTING_SPECS[card.key];
          const CardIcon = SETTING_ICONS[card.key];
          const StatusIcon = card.hasDraft ? FileEdit : CheckCircle2;
          const state = card.hasDraft ? "ฉบับร่างรอเผยแพร่" : card.hasPublished ? "แสดงอยู่" : "ยังไม่เคยตั้งค่า (เว็บใช้ข้อความตัวอย่าง)";
          return (
            <li key={card.key}>
              <details className={styles.card} open={card.hasDraft}>
                <summary>
                  <div className={styles.summaryLeft}>
                    <span className={styles.summaryIcon} aria-hidden="true">
                      <CardIcon size={19} strokeWidth={1.9} />
                    </span>
                    <span className={styles.summaryCopy}>
                      <span className={styles.summaryTitle}>{spec.label}</span>
                      <span className={styles.summarySub}>{spec.description}</span>
                    </span>
                  </div>
                  <div className={styles.summaryRight}>
                    <span className={styles.badge} data-status={card.hasDraft ? "draft" : card.hasPublished ? "published" : undefined}>
                      <StatusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                      {state}
                    </span>
                    <ChevronDown size={18} strokeWidth={2} className={styles.summaryChevron} aria-hidden="true" />
                  </div>
                </summary>
                <div className={styles.cardBody}>
                  <p className={styles.cardDescription}>{spec.description}</p>
                  {card.authorId ? (
                    <p className={styles.cardMetaNote}>
                      <Clock size={14} strokeWidth={2} aria-hidden="true" />
                      แก้ไขล่าสุดโดย {names.get(card.authorId) ?? "ไม่ทราบชื่อ"}
                      {card.updatedAt ? ` เมื่อ ${formatThaiDate(card.updatedAt)}` : ""}
                    </p>
                  ) : null}
                  {card.key === "about" ? (
                    <div className={styles.actions}>
                      <LinkButton href="/app/site/about" icon={Landmark}>
                        เปิดหน้าจัดการเกี่ยวกับเรา
                      </LinkButton>
                      {card.hasDraft ? (
                        <LinkButton href="/app/site/about/preview" variant="secondary" icon={Eye}>
                          ดูตัวอย่างหน้าเกี่ยวกับเรา
                        </LinkButton>
                      ) : null}
                    </div>
                  ) : (
                    <SettingCardForm
                      settingKey={card.key}
                      fields={spec.fields}
                      initial={card.values}
                      hasDraft={card.hasDraft}
                      canManage={can(actor, "content.manage")}
                      canPublish={can(actor, "content.publish")}
                      isLastEditor={card.authorId === actor.id}
                    />
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
