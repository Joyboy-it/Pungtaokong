import { HeartHandshake, LogIn, Menu } from "lucide-react";
import Link from "next/link";
import { FOUNDATION_NAME } from "../content";
import { DONATE_HREF, LOGIN_HREF, siteNavItems } from "../site-nav";
import styles from "../site.module.css";

export function SiteHeader() {
  const items = siteNavItems();
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brand}>
          {FOUNDATION_NAME}
        </Link>

        <nav aria-label="เมนูหลัก" className={styles.navDesktop}>
          <ul className={styles.navList}>
            {items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={styles.navLink}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.headerActions}>
          <Link href={LOGIN_HREF} className={styles.loginLink}>
            <LogIn size={24} strokeWidth={2} aria-hidden="true" />
            <span>เข้าสู่ระบบ</span>
          </Link>
          <Link href={DONATE_HREF} className={`${styles.donate} ${styles.donateHeader}`}>
            <HeartHandshake size={24} strokeWidth={2} aria-hidden="true" />
            <span>บริจาค</span>
          </Link>
        </div>

        <details className={styles.navMobile}>
          <summary className={styles.menuButton}>
            <Menu size={28} strokeWidth={2} aria-hidden="true" />
            <span>เมนู</span>
          </summary>
          <nav aria-label="เมนูหลักบนมือถือ" className={styles.menuPanel}>
            <ul className={styles.menuList}>
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={styles.menuLink}>
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href={LOGIN_HREF} className={styles.menuLink}>
                  เข้าสู่ระบบ
                </Link>
              </li>
            </ul>
          </nav>
        </details>
      </div>
    </header>
  );
}
