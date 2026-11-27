import { ChevronRight, HandCoins, Landmark, ListChecks, Receipt, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import { approval } from "@/modules/approval";
import { expenses } from "@/modules/expenses";
import { can, getLanguage } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import { translate, type MessageKey } from "@/i18n";
import { requirePageActor } from "../guard";
import { HomeClock } from "./HomeClock";
import styles from "./home.module.css";

const EXPENSE_VIEW = ["record.create", "record.review", "record.approve", "record.post", "report.view", "audit.view"] as const;

type Tone = "blue" | "green" | "amber" | "violet" | "rose";

const MODULES: { href: string; title: MessageKey; text: MessageKey; icon: LucideIcon; tone: Tone; show: (actor: Parameters<typeof can>[0]) => boolean }[] = [
  {
    href: "/app/expenses",
    title: "nav.expenses",
    text: "home.module.expenses",
    icon: Receipt,
    tone: "blue",
    show: (actor) => EXPENSE_VIEW.some((permission) => can(actor, permission)),
  },
  {
    href: "/app/auction",
    title: "nav.income",
    text: "home.module.income",
    icon: HandCoins,
    tone: "rose",
    show: (actor) => EXPENSE_VIEW.some((permission) => can(actor, permission)),
  },
  {
    href: "/app/treasury",
    title: "nav.treasury",
    text: "home.module.treasury",
    icon: Landmark,
    tone: "green",
    show: (actor) => can(actor, "treasury.manage") || can(actor, "report.view") || can(actor, "record.create"),
  },
  {
    href: "/app/queue",
    title: "nav.queue",
    text: "home.module.queue",
    icon: ListChecks,
    tone: "amber",
    show: (actor) => can(actor, "record.review") || can(actor, "record.approve"),
  },
  {
    href: "/app/settings",
    title: "nav.settings",
    text: "home.module.settings",
    icon: Settings,
    tone: "violet",
    show: (actor) => can(actor, "users.manage") || can(actor, "settings.manage") || can(actor, "chart.manage"),
  },
];

export default async function HomePage() {
  const actor = await requirePageActor();
  const { name } = await requireSession(await headers());
  const seeExpenses = EXPENSE_VIEW.some((permission) => can(actor, permission));
  const modules = MODULES.filter((item) => item.show(actor));

  const data = await withTransaction(async (tx) => ({
    review: can(actor, "record.review") ? (await approval.listByStatus(tx, "pending_review")).length : null,
    approval: can(actor, "record.approve") ? (await approval.listByStatus(tx, "pending_approval")).length : null,
    recent: seeExpenses ? await expenses.list(tx, actor, { page: 1 }) : null,
    language: await getLanguage(tx, actor.id),
  }));
  const pending = (data.review ?? 0) + (data.approval ?? 0);
  const language = data.language;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroTop}>
          <div>
            <h1>
              {translate(language, "home.hello")} {name}
            </h1>
            <p className={styles.welcome}>{translate(language, "home.welcome")}</p>
          </div>
          <HomeClock nowIso={new Date().toISOString()} language={language} />
        </div>

      </header>

      {data.review === null && data.approval === null ? <p className={styles.note}>{translate(language, "home.none")}</p> : null}

      {modules.length > 0 ? (
        <section className={styles.menuSection} aria-label={translate(language, "home.frequent")}>
          <h2>{translate(language, "home.frequent")}</h2>
          <div className={styles.menu}>
            {modules.map((item) => {
              const Icon = item.icon;
              const badge = item.href === "/app/queue" ? pending : 0;
              return (
                <Link key={item.href} href={item.href} className={styles.card}>
                  <span className={styles.cardTop}>
                    <span className={styles.moduleIcon} data-tone={item.tone}>
                      <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <ChevronRight className={styles.chevron} size={28} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className={styles.moduleText}>
                    <strong>{translate(language, item.title)}</strong>
                    <small>{translate(language, item.text)}</small>
                  </span>
                  {item.href === "/app/queue" && data.review !== null ? (
                    <span className={styles.count}>
                      {translate(language, "home.review")} <strong className="numeric">{data.review}</strong> {translate(language, "common.item")}
                    </span>
                  ) : null}
                  {item.href === "/app/queue" && data.approval !== null ? (
                    <span className={styles.count}>
                      {translate(language, "home.approval")} <strong className="numeric">{data.approval}</strong> {translate(language, "common.item")}
                    </span>
                  ) : null}
                  {item.href === "/app/expenses" && data.recent ? (
                    <span className={styles.count}>
                      {translate(language, "home.expenses")} <strong className="numeric">{data.recent.total}</strong> {translate(language, "common.item")}
                    </span>
                  ) : null}
                  {badge > 0 ? (
                    <em className={styles.badge}>
                      {translate(language, "home.pending")} {badge} {translate(language, "common.item")}
                    </em>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
