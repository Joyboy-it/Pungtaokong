import { Building2, Car, Contact, FolderTree, Gavel, Gift, Globe, IdCard, Landmark, ListChecks, Paperclip, Receipt, Settings2, SquarePen, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can, getLanguage } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { translate, type MessageKey } from "@/i18n";
import { requirePageActor } from "../guard";
import { canSeeIncome } from "./auction/access";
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
  { href: "/app/members", title: "home.card.member", text: "home.card.memberText", icon: IdCard, tone: "green", show: canSeeIncome },
  { href: "/app/files", title: "home.card.files", text: "home.card.filesText", icon: Paperclip, tone: "green", show: seeMoney },
];

const EXPENSES: Card[] = [
  { href: "/app/expenses/new", title: "home.card.expenseNew", text: "home.card.expenseNewText", icon: SquarePen, tone: "blue", show: (actor) => can(actor, "record.create") },
  { href: "/app/expenses", title: "home.card.expenseList", text: "home.card.expenseListText", icon: Receipt, tone: "blue", show: seeMoney },
  { href: "/app/queue", title: "home.card.queue", text: "home.card.queueText", icon: ListChecks, tone: "amber", show: (actor) => can(actor, "record.review") },
];

const SETTINGS: Card[] = [
  {
    href: "/app/treasury",
    title: "home.card.treasury",
    text: "home.card.treasuryText",
    icon: Landmark,
    tone: "green",
    show: (actor) => can(actor, "treasury.manage") || can(actor, "report.view") || can(actor, "record.create"),
  },
  { href: "/app/settings/users", title: "home.card.users", text: "home.card.usersText", icon: Users, tone: "violet", show: (actor) => can(actor, "users.manage") },
  { href: "/app/settings/categories", title: "home.card.categories", text: "home.card.categoriesText", icon: FolderTree, tone: "violet", show: (actor) => can(actor, "settings.manage") },
  { href: "/app/settings/accounts", title: "home.card.chart", text: "home.card.chartText", icon: Settings2, tone: "violet", show: (actor) => can(actor, "chart.manage") },
];

const SITE: Card[] = [
  {
    href: "/app/site",
    title: "home.card.site",
    text: "home.card.siteText",
    icon: Globe,
    tone: "rose",
    show: (actor) => can(actor, "content.manage") || can(actor, "content.publish"),
  },
];

export default async function HomePage() {
  const actor = await requirePageActor();
  const income = INCOME.filter((item) => item.show(actor));
  const expenseCards = EXPENSES.filter((item) => item.show(actor));
  const settings = SETTINGS.filter((item) => item.show(actor));
  const site = SITE.filter((item) => item.show(actor));
  const language = await withTransaction((tx) => getLanguage(tx, actor.id));
  const t = (key: MessageKey) => translate(language, key);

  const sections = [
    { title: "home.section.income" as const, items: income },
    { title: "home.section.expenses" as const, items: expenseCards },
    { title: "home.section.site" as const, items: site },
    { title: "home.section.settings" as const, items: settings },
  ].filter((section) => section.items.length > 0);

  return (
    <div className={styles.page}>
      {sections.map((section) => (
        <section key={section.title} className={styles.menuSection} aria-label={t(section.title)}>
          <h2>{t(section.title)}</h2>
          <div className={styles.menu}>
            {section.items.map((item) => {
              const Icon = item.icon;
              const face = (
                <>
                  <span className={styles.moduleIcon} data-tone={item.tone}>
                    <Icon size={32} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className={styles.moduleText}>
                    <strong>{t(item.title)}</strong>
                    <small>{t(item.text)}</small>
                  </span>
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
