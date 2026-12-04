import Link from "next/link";
import type { SiteConfig } from "../config";
import { LOGIN_HREF, PRIVACY_HREF, siteNavItems } from "../site-nav";
import styles from "../site.module.css";
import { MapEmbed } from "./MapEmbed";

export function SiteFooter({
  config,
  facebookAllowed,
  mapsAllowed,
}: {
  config: SiteConfig;
  facebookAllowed: boolean;
  mapsAllowed: boolean;
}) {
  const { contact, social, identity } = config;
  const mapUrl = contact.mapUrl;
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <section aria-labelledby="footer-contact">
          <h2 id="footer-contact" className={styles.footerHeading}>
            ติดต่อ {identity.name}
          </h2>
          <address className={styles.address}>
            {contact.address ? <p>{contact.address}</p> : null}
            {contact.phone ? <p>โทร {contact.phone}</p> : null}
            {contact.email ? <p>อีเมล {contact.email}</p> : null}
            {contact.hours ? <p>เวลาทำการ {contact.hours}</p> : null}
          </address>
          {mapUrl ? (
            <MapEmbed
              allowed={mapsAllowed}
              facebook={facebookAllowed}
              frameClassName={styles.footerMap}
              linkClassName={styles.footerMapLink}
              mapUrl={mapUrl}
            />
          ) : null}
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
      <p className={styles.copyright}>© {identity.name}</p>
    </footer>
  );
}
