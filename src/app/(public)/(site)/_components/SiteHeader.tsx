import { HeartHandshake, LogIn, Menu } from "lucide-react";
import Link from "next/link";
import type { Identity } from "../identity";
import { LOGIN_HREF, siteNavItems } from "../site-nav";
import styles from "../site.module.css";

export function SiteHeader({ identity }: { identity: Identity }) {
  const items = siteNavItems();
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brand}>
          {identity.logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- โลโก้ที่อัปโหลดเสิร์ฟจากเส้นทาง /media ของเราเอง ไม่ผ่าน next/image
            <img className={styles.brandLogo} src={identity.logoSrc} alt={identity.name} />
          ) : (
            <span className={styles.brandPlate}>
              <HeartHandshake className={styles.brandIcon} size={32} strokeWidth={2} aria-hidden="true" />
              <span className={styles.srOnly}>{identity.name}</span>
            </span>
          )}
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
