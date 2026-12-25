"use client";

import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Handshake,
  Images,
  Landmark,
  LayoutDashboard,
  Newspaper,
  Quote,
  Settings2,
  ShoppingBag,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./studio.module.css";

type NavEntry = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

const OVERVIEW: NavEntry[] = [{ href: "/app/site", label: "ภาพรวมเว็บไซต์", icon: LayoutDashboard, exact: true }];

const CONTENT_ITEMS: NavEntry[] = [
  { href: "/app/site/projects", label: "โครงการ", icon: FileText },
  { href: "/app/site/news", label: "ข่าวและกิจกรรม", icon: Newspaper },
  { href: "/app/site/albums", label: "อัลบั้มกิจกรรม", icon: Images },
  { href: "/app/site/products", label: "สินค้า", icon: ShoppingBag },
  { href: "/app/site/testimonials", label: "เสียงจากผู้รับประโยชน์", icon: Quote },
  { href: "/app/site/sponsors", label: "ผู้สนับสนุนหลัก", icon: Handshake },
  { href: "/app/site/books", label: "หนังสือและวารสาร", icon: BookOpen },
];

const PAGE_ITEMS: NavEntry[] = [
  { href: "/app/site/about", label: "หน้าเกี่ยวกับเรา", icon: Landmark },
  { href: "/app/site/settings", label: "ตั้งค่าหน้าเว็บ", icon: Settings2 },
];

function isActive(pathname: string, entry: NavEntry): boolean {
  if (entry.exact) return pathname === entry.href;
  return pathname === entry.href || pathname.startsWith(`${entry.href}/`);
}

function NavGroup({ label, items, pathname }: { label: string; items: NavEntry[]; pathname: string }) {
  return (
    <div className={styles.navGroup}>
      <span className={styles.navGroupLabel}>{label}</span>
      <ul className={styles.navList}>
        {items.map((entry) => {
          const Icon = entry.icon;
          const active = isActive(pathname, entry);
          return (
            <li key={entry.href}>
              <Link href={entry.href} className={styles.navLink} aria-current={active ? "page" : undefined}>
                <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                <span>{entry.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** แถบนำทางเฉพาะส่วนจัดการเว็บไซต์ (/app/site): ด้านข้างบนเดสก์ท็อป และแถบเลื่อนแนวนอนบนมือถือ */
export function SiteStudioNav() {
  const pathname = usePathname() ?? "/app/site";

  return (
    <aside className={styles.sidebar} aria-label="เมนูจัดการเว็บไซต์">
      <div className={styles.brandBar}>
        <Link href="/app/site" className={styles.brandIdentity}>
          <span className={styles.brandBadge} aria-hidden="true">
            <Globe size={18} strokeWidth={2} />
          </span>
          <span>
            <span className={styles.brandTitle}>จัดการเว็บไซต์</span>
            <span className={styles.brandSub}>สตูดิโอเนื้อหาสาธารณะ</span>
          </span>
        </Link>
        <Link href="/app" className={styles.backApp}>
          <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>กลับหน้าหลักระบบ</span>
        </Link>
      </div>

      <nav className={styles.navScroll} aria-label="หมวดจัดการเว็บไซต์">
        <NavGroup label="ภาพรวม" items={OVERVIEW} pathname={pathname} />
        <NavGroup label="จัดการเนื้อหา" items={CONTENT_ITEMS} pathname={pathname} />
        <NavGroup label="โครงสร้างหน้าเว็บ" items={PAGE_ITEMS} pathname={pathname} />
      </nav>

      <div className={styles.sidebarFoot}>
        <Link href="/app/site/preview" className={styles.footLink}>
          <span className={styles.footLinkInner}>
            <Eye size={16} strokeWidth={2} aria-hidden="true" />
            <span>ตัวอย่างหน้าแรก</span>
          </span>
        </Link>
        <Link href="/" target="_blank" rel="noopener noreferrer" className={styles.footLink}>
          <span className={styles.footLinkInner}>
            <Globe size={16} strokeWidth={2} aria-hidden="true" />
            <span>เปิดหน้าเว็บจริง</span>
          </span>
          <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}
