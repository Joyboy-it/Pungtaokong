import Link from "next/link";
import type { SiteConfig } from "../config";
import { FOUNDATION_NAME } from "../content";
import { LOGIN_HREF, PRIVACY_HREF, siteNavItems } from "../site-nav";
import styles from "../site.module.css";

export function SiteFooter({ config }: { config: SiteConfig }) {
  const { contact, social } = config;
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <section aria-labelledby="footer-contact">
          <h2 id="footer-contact" className={styles.footerHeading}>
            ติดต่อ {FOUNDATION_NAME}
          </h2>
          <address className={styles.address}>
            {contact.address ? <p>{contact.address}</p> : null}
            {contact.phone ? <p>โทร {contact.phone}</p> : null}
            {contact.email ? <p>อีเมล {contact.email}</p> : null}
            {contact.hours ? <p>เวลาทำการ {contact.hours}</p> : null}
          </address>
        </section>

        <nav aria-labelledby="footer-links">
          <h2 id="footer-links" className={styles.footerHeading}>
            ลิงก์
          </h2>
          <ul className={styles.footerList}>
            {siteNavItems().map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
            <li>
              <Link href={PRIVACY_HREF}>นโยบายข้อมูลส่วนบุคคล (PDPA)</Link>
            </li>
            <li>
              <Link href={LOGIN_HREF}>เข้าสู่ระบบ</Link>
            </li>
          </ul>
        </nav>

        {social.length > 0 ? (
          <nav aria-labelledby="footer-social">
            <h2 id="footer-social" className={styles.footerHeading}>
              ติดตามเรา
            </h2>
            <ul className={styles.footerList}>
              {social.map((s) => (
                <li key={s.href}>
                  <a href={s.href} rel="noopener noreferrer">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
      <p className={styles.copyright}>© {FOUNDATION_NAME}</p>
    </footer>
  );
}
