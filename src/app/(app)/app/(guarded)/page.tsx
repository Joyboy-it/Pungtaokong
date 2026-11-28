import { Building2, Car, ChevronRight, Contact, FolderTree, Gavel, Gift, Landmark, ListChecks, Paperclip, Receipt, Scale, Settings2, SquarePen, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import { expenses } from "@/modules/expenses";
import { can, getLanguage } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { translate, type MessageKey } from "@/i18n";
import { requirePageActor } from "../guard";
import styles from "./home.module.css";

const EXPENSE_VIEW = ["record.create", "record.review", "record.approve", "record.post", "report.view", "audit.view"] as const;

type Tone = "blue" | "green" | "amber" | "violet" | "rose";

type Card = {
  href?: string;
  title: MessageKey;
  text: MessageKey;
  icon: LucideIcon;
  tone: Tone;
  show: (actor: Actor) => boolean;
};

const seeMoney = (actor: Actor) => EXPENSE_VIEW.some((permission) => can(actor, permission));

const INCOME: Card[] = [
  { href: "/app/auction/donations", title: "home.card.donation", text: "home.card.donationText", icon: Gift, tone: "rose", show: seeMoney },
  { title: "home.card.parking", text: "home.card.parkingText", icon: Car, tone: "blue", show: seeMoney },
  { title: "home.card.rental", text: "home.card.rentalText", icon: Building2, tone: "green", show: seeMoney },
  { href: "/app/parties", title: "home.card.party", text: "home.card.partyText", icon: Contact, tone: "violet", show: seeMoney },
  { href: "/app/auction", title: "home.card.auction", text: "home.card.auctionText", icon: Gavel, tone: "amber", show: seeMoney },
  { href: "/app/files", title: "home.card.files", text: "home.card.filesText", icon: Paperclip, tone: "green", show: seeMoney },
];

const EXPENSES: Card[] = [
  { href: "/app/expenses/new", title: "home.card.expenseNew", text: "home.card.expenseNewText", icon: SquarePen, tone: "blue", show: (actor) => can(actor, "record.create") },
  { href: "/app/expenses", title: "home.card.expenseList", text: "home.card.expenseListText", icon: Receipt, tone: "blue", show: seeMoney },
  { href: "/app/queue", title: "home.card.queue", text: "home.card.queueText", icon: ListChecks, tone: "amber", show: (actor) => can(actor, "record.review") || can(actor, "record.approve") },
  {
    href: "/app/treasury",
    title: "home.card.treasury",
    text: "home.card.treasuryText",
    icon: Landmark,
    tone: "green",
    show: (actor) => can(actor, "treasury.manage") || can(actor, "report.view") || can(actor, "record.create"),
  },
];

const SETTINGS: Card[] = [
  { href: "/app/settings/users", title: "home.card.users", text: "home.card.usersText", icon: Users, tone: "violet", show: (actor) => can(actor, "users.manage") },
  { href: "/app/settings/categories", title: "home.card.categories", text: "home.card.categoriesText", icon: FolderTree, tone: "violet", show: (actor) => can(actor, "settings.manage") },
  { href: "/app/settings/limits", title: "home.card.limits", text: "home.card.limitsText", icon: Scale, tone: "violet", show: (actor) => can(actor, "settings.manage") },
  { href: "/app/settings/accounts", title: "home.card.chart", text: "home.card.chartText", icon: Settings2, tone: "violet", show: (actor) => can(actor, "chart.manage") },
];

export default async function HomePage() {
  const actor = await requirePageActor();
  const seeExpenses = seeMoney(actor);
  const income = INCOME.filter((item) => item.show(actor));
  const expenseCards = EXPENSES.filter((item) => item.show(actor));
  const settings = SETTINGS.filter((item) => item.show(actor));

  const data = await withTransaction(async (tx) => ({
    review: can(actor, "record.review") ? (await approval.listByStatus(tx, "pending_review")).length : null,
    approval: can(actor, "record.approve") ? (await approval.listByStatus(tx, "pending_approval")).length : null,
    recent: seeExpenses ? await expenses.list(tx, actor, { page: 1 }) : null,
    language: await getLanguage(tx, actor.id),
  }));
  const pending = (data.review ?? 0) + (data.approval ?? 0);
  const language = data.language;
  const t = (key: MessageKey) => translate(language, key);

  const sections = [
    { title: "home.section.income" as const, items: income },
    { title: "home.section.expenses" as const, items: expenseCards },
    { title: "home.section.settings" as const, items: settings },
  ].filter((section) => section.items.length > 0);

  return (
    <div className={styles.page}>
      {data.review === null && data.approval === null ? <p className={styles.note}>{t("home.none")}</p> : null}

      {sections.map((section) => (
        <section key={section.title} className={styles.menuSection} aria-label={t(section.title)}>
          <h2>{t(section.title)}</h2>
          <div className={styles.menu}>
            {section.items.map((item) => {
              const Icon = item.icon;
              const face = (
                <>
                  <span className={styles.cardTop}>
                    <span className={styles.moduleIcon} data-tone={item.tone}>
                      <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    {item.href ? <ChevronRight className={styles.chevron} size={28} strokeWidth={2} aria-hidden="true" /> : null}
                  </span>
                  <span className={styles.moduleText}>
                    <strong>{t(item.title)}</strong>
                    <small>{t(item.text)}</small>
                  </span>
                  {item.href === "/app/queue" && data.review !== null ? (
                    <span className={styles.count}>
                      {t("home.review")} <strong className="numeric">{data.review}</strong> {t("common.item")}
                    </span>
                  ) : null}
                  {item.href === "/app/queue" && data.approval !== null ? (
                    <span className={styles.count}>
                      {t("home.approval")} <strong className="numeric">{data.approval}</strong> {t("common.item")}
                    </span>
                  ) : null}
                  {item.href === "/app/expenses" && data.recent ? (
                    <span className={styles.count}>
                      {t("home.expenses")} <strong className="numeric">{data.recent.total}</strong> {t("common.item")}
                    </span>
                  ) : null}
                  {item.href === "/app/queue" && pending > 0 ? (
                    <em className={styles.badge}>
                      {t("home.pending")} {pending} {t("common.item")}
                    </em>
                  ) : null}
                  {item.href ? null : <em className={styles.badge}>{t("home.soon")}</em>}
                </>
              );
              return item.href ? (
                <Link key={item.title} href={item.href} className={styles.card}>
                  {face}
                </Link>
              ) : (
                <div key={item.title} className={`${styles.card} ${styles.soon}`} aria-disabled="true">
                  {face}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
