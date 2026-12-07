"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SiteNavItem } from "../site-nav";
import styles from "../site.module.css";

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** ลิงก์แถบเมนูบน หน้าปัจจุบันและหน้าย่อยของหมวดนั้นได้ aria-current */
export function SiteNavLinks({ items, linkClass }: { items: SiteNavItem[]; linkClass: string }) {
  const pathname = usePathname();
  return items.map((item) => {
    const current = isCurrent(pathname, item.href);
    return (
      <li key={item.href}>
        <Link href={item.href} className={linkClass} aria-current={current ? "page" : undefined}>
          <span className={styles.navLabel}>{item.label}</span>
        </Link>
      </li>
    );
  });
}
