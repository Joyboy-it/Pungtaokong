"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { translate, type Language } from "@/i18n";
import { linePictureUrl } from "@/modules/identity/internal/line-provider";
import type { TextSize } from "@/modules/identity";
import { LanguageControl } from "./LanguageControl";
import { ICONS } from "./NavLinks";
import { SignOutButton } from "./SignOutButton";
import { TextSizeControl } from "./TextSizeControl";
import type { NavItem } from "./nav";
import styles from "./UserMenu.module.css";

/** เมนูผู้ใช้ที่แถบบน: ชื่อ ขนาดตัวอักษร ตั้งค่า บัญชีของฉัน ออกจากระบบ (เปิด/ปิดแบบ disclosure ปิดด้วย Esc คลิกนอกเมนู หรือย้ายโฟกัสออก) */
export function UserMenu({
  name,
  image = null,
  items,
  textSize,
  onTextSize,
  language,
  onLanguage,
}: {
  name: string;
  image?: string | null;
  items: NavItem[];
  textSize: TextSize;
  onTextSize: (size: TextSize) => void;
  language: Language;
  onLanguage: (language: Language) => void;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const initial = Array.from(name.trim())[0] ?? "?";
  const picture = linePictureUrl(image);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onFocusIn(event: FocusEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.root} ref={root}>
      <button
        type="button"
        ref={toggle}
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${translate(language, "shell.userMenu")} ${name}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.avatar} aria-hidden="true">
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element -- รูปโปรไฟล์จาก LINE เป็น URL ภายนอกที่เปลี่ยนทุกครั้งที่เข้าสู่ระบบ
            <img className={styles.photo} src={picture} alt="" />
          ) : (
            initial
          )}
        </span>
        <span className={styles.name} aria-hidden="true">
          {name}
        </span>
        <ChevronDown size={20} strokeWidth={2} aria-hidden="true" className={open ? styles.chevronOpen : styles.chevron} />
      </button>
      {open ? (
        <div id={panelId} className={styles.panel}>
          <p className={styles.panelName}>{name}</p>
          <div className={styles.size}>
            <LanguageControl language={language} onChange={onLanguage} mode="account" />
            <TextSizeControl size={textSize} onChange={onTextSize} />
          </div>
          <ul className={styles.list}>
            {items.map((item) => {
              const Icon = ICONS[item.icon];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={styles.item}
                    aria-current={pathname.startsWith(item.href) ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={20} strokeWidth={2} aria-hidden="true" />
                    <span>{translate(language, item.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className={styles.divider}>
            <SignOutButton />
          </div>
        </div>
      ) : null}
    </div>
  );
}
