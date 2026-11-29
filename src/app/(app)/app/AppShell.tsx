"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { FOUNDATION_NAME } from "@/app/(public)/content";
import { translate, type Language } from "@/i18n";
import { LanguageProvider } from "@/i18n/context";
import type { TextSize } from "@/modules/identity";
import { IdleGuard } from "./IdleGuard";
import { NavLinks } from "./NavLinks";
import { UserMenu } from "./UserMenu";
import type { NavItem } from "./nav";
import styles from "./AppShell.module.css";

type Props = { name: string; items: NavItem[]; initialTextSize: TextSize; initialLanguage?: Language; children: ReactNode };

const ENTRY = /^\/app\/expenses\/([^/]+\/edit|new)$/;

/** เมนูของตัวผู้ใช้ อยู่แถบบนข้างชื่อ ไม่อยู่ในเมนูหลัก */
const USER_ICONS = ["settings", "account"];

function BrandMark() {
  return (
    <svg className={styles.mark} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#1d4ed8" />
      <path
        d="M24 34s-10-6.2-10-12.2A5.2 5.2 0 0 1 24 18a5.2 5.2 0 0 1 10 3.8C34 27.8 24 34 24 34z"
        fill="#ffffff"
      />
    </svg>
  );
}

/** โครงหลังบ้าน: แถบบนยาวเต็มจอ หน้าแรกเป็นการ์ดเมนู ไม่มีเมนูข้างบนคอม แถบล่างบนมือถือ หน้าบันทึกรายจ่ายซ่อนแถบล่าง */
export function AppShell({ name, items, initialTextSize, initialLanguage = "th", children }: Props) {
  const [textSize, setTextSize] = useState<TextSize>(initialTextSize);
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const pathname = usePathname();
  const entry = ENTRY.test(pathname);
  const home = pathname === "/app";
  const wide = pathname === "/app/auction/donations" || entry;
  const mainItems = items.filter((item) => !USER_ICONS.includes(item.icon));
  const userItems = items.filter((item) => USER_ICONS.includes(item.icon));

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return (
    <LanguageProvider language={language}>
    <div data-text-scale={textSize} className={[styles.shell, entry ? styles.entry : null, home ? styles.home : null, wide ? styles.wide : null].filter(Boolean).join(" ")}>
      <a href="#main" className={styles.skip}>
        {translate(language, "shell.skip")}
      </a>
      <header className={styles.topbar}>
        <p className={styles.product}>
          <Link href="/app" className={styles.brand}>
            <BrandMark />
            <span>{FOUNDATION_NAME}</span>
          </Link>
        </p>
        <div className={styles.topTools}>
          <UserMenu
            name={name}
            items={userItems}
            textSize={textSize}
            onTextSize={setTextSize}
            language={language}
            onLanguage={setLanguage}
          />
        </div>
      </header>
      {entry ? null : (
        <nav aria-label={translate(language, "shell.nav")} className={styles.nav}>
          <NavLinks items={mainItems} />
        </nav>
      )}
      <main id="main" className={styles.main}>
        {children}
      </main>
      <IdleGuard />
    </div>
    </LanguageProvider>
  );
}
