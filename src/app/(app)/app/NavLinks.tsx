"use client";

import { CircleUser, HandCoins, House, Landmark, ListChecks, Receipt, Settings, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { translate } from "@/i18n";
import { useLanguage } from "@/i18n/context";
import type { NavIcon, NavItem } from "./nav";
import styles from "./AppShell.module.css";

export const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  users: Users,
  settings: Settings,
  account: CircleUser,
  treasury: Landmark,
  expenses: Receipt,
  income: HandCoins,
  queue: ListChecks,
};

function ItemLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const language = useLanguage();
  const Icon = ICONS[item.icon];
  const current = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
  return (
    <Link
      href={item.href}
      className={styles.navLink}
      aria-current={current ? "page" : undefined}
      data-icon={item.icon}
    >
      <Icon size={24} strokeWidth={2} aria-hidden="true" />
      <span>{translate(language, item.labelKey)}</span>
    </Link>
  );
}

const GROUP_LABEL: Record<string, string> = { money: "การเงิน", work: "งาน", system: "ระบบ" };

function groupOf(href: string): "home" | "money" | "work" | "system" {
  if (href === "/app") return "home";
  if (href === "/app/expenses" || href === "/app/treasury" || href === "/app/auction") return "money";
  if (href === "/app/queue") return "work";
  return "system";
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const home = items.find((item) => groupOf(item.href) === "home");
  const money = items.filter((item) => groupOf(item.href) === "money");
  const work = items.filter((item) => groupOf(item.href) === "work");
  const system = items.filter((item) => groupOf(item.href) === "system");

  function group(label: string, rows: NavItem[]) {
    if (rows.length === 0) return null;
    return (
      <>
        <li className={styles.groupLabel}>{label}</li>
        {rows.map((item) => (
          <li key={item.href} className={styles.navItem}>
            <ItemLink item={item} pathname={pathname} />
          </li>
        ))}
      </>
    );
  }

  return (
    <ul className={styles.navList}>
      {home ? (
        <li className={styles.navItem}>
          <ItemLink item={home} pathname={pathname} />
        </li>
      ) : null}
      {group(GROUP_LABEL.money, money)}
      {group(GROUP_LABEL.work, work)}
      {group(GROUP_LABEL.system, system)}
    </ul>
  );
}
