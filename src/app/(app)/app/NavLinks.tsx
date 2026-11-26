"use client";

import { CircleUser, House, Landmark, ListChecks, Receipt, Settings, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavIcon, NavItem } from "./nav";
import styles from "./AppShell.module.css";

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  users: Users,
  settings: Settings,
  account: CircleUser,
  treasury: Landmark,
  expenses: Receipt,
  queue: ListChecks,
};

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className={styles.navList}>
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const current = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        return (
          <li key={item.href} className={styles.navItem}>
            <Link href={item.href} className={styles.navLink} aria-current={current ? "page" : undefined}>
              <Icon size={28} strokeWidth={2} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
