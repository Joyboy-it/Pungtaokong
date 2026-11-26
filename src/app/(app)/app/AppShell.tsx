"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import type { TextSize } from "@/modules/identity";
import { IdleGuard } from "./IdleGuard";
import { NavLinks } from "./NavLinks";
import { SignOutButton } from "./SignOutButton";
import { TextSizeControl } from "./TextSizeControl";
import type { NavItem } from "./nav";
import styles from "./AppShell.module.css";

type Props = { name: string; items: NavItem[]; initialTextSize: TextSize; children: ReactNode };

/** โครงหลังบ้าน: แถบข้างซ้าย (จอกว้าง) หรือแถบล่าง (จอแคบ) ขนาดตัวอักษรปรับได้ และออกเมื่อไม่ใช้งาน */
export function AppShell({ name, items, initialTextSize, children }: Props) {
  const [textSize, setTextSize] = useState<TextSize>(initialTextSize);

  return (
    <div data-text-scale={textSize} className={styles.shell}>
      <a href="#main" className={styles.skip}>
        ข้ามไปเนื้อหาหลัก
      </a>
      <header className={styles.brand}>
        <p className={styles.userName}>{name}</p>
      </header>
      <nav aria-label="เมนูหลัก" className={styles.nav}>
        <NavLinks items={items} />
      </nav>
      <div className={styles.tools}>
        <TextSizeControl size={textSize} onChange={setTextSize} />
        <SignOutButton />
      </div>
      <main id="main" className={styles.main}>
        {children}
      </main>
      <IdleGuard />
    </div>
  );
}
