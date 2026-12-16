import { CheckCircle2, Eye, FileEdit, Landmark } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { SETTING_SPECS, siteContent } from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { NoAccess } from "../_components/NoAccess";
import { SettingCardForm } from "../_components/SettingCardForm";
import styles from "../site.module.css";

export const metadata = { title: "ตั้งค่าหน้าเว็บ" };

export default async function SiteSettingsPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref="/app/site" title="ตั้งค่าหน้าเว็บ" />;

  const { cards, names } = await withTransaction(async (tx) => {
    const cards = await siteContent.listSettingCards(tx, actor);
    return { cards, names: await displayNames(tx, cards.flatMap((card) => (card.authorId ? [card.authorId] : []))) };
  });

  return (
    <>
      <PageHead
        backHref="/app/site"
        title="ตั้งค่าหน้าเว็บ"
        description="แต่ละการ์ดบันทึกเป็นฉบับร่างก่อน แล้วผู้เผยแพร่อีกคนตรวจและเผยแพร่ ระหว่างนั้นเว็บยังแสดงฉบับเดิม"
      />
      {cards.some((card) => card.hasDraft) ? (
        <div className={styles.actions}>
          <LinkButton href="/app/site/preview" variant="secondary" icon={Eye}>
            ดูตัวอย่างหน้าแรก
          </LinkButton>
        </div>
      ) : null}
      <ul className={styles.cards}>
        {cards.map((card) => {
          const spec = SETTING_SPECS[card.key];
          const Icon = card.hasDraft ? FileEdit : CheckCircle2;
          const state = card.hasDraft ? "ฉบับร่างรอเผยแพร่" : card.hasPublished ? "แสดงอยู่" : "ยังไม่เคยตั้งค่า (เว็บใช้ข้อความตัวอย่าง)";
          return (
            <li key={card.key}>
              <details className={styles.card} open={card.hasDraft}>
                <summary>
                  <span>{spec.label}</span>
                  <span className={styles.badge} data-status={card.hasDraft ? "draft" : card.hasPublished ? "published" : undefined}>
                    <Icon size={18} strokeWidth={2} aria-hidden="true" />
                    {state}
                  </span>
                </summary>
                <div className={styles.cardBody}>
                  <p className={styles.cardDescription}>{spec.description}</p>
                  {card.authorId ? (
                    <p className={styles.note}>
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
