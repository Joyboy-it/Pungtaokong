import { ArrowUpRight, ChevronRight, Clock, Mail, MapPin, Phone } from "lucide-react";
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
            {contact.address ? (
              <p>
                <span className={styles.contactIcon}>
                  <MapPin size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span>{contact.address}</span>
              </p>
            ) : null}
            {contact.phone ? (
              <p>
                <span className={styles.contactIcon}>
                  <Phone size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span>โทร {contact.phone}</span>
              </p>
            ) : null}
            {contact.email ? (
              <p>
                <span className={styles.contactIcon}>
                  <Mail size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span>อีเมล {contact.email}</span>
              </p>
            ) : null}
            {contact.hours ? (
              <p>
                <span className={styles.contactIcon}>
                  <Clock size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span>เวลาทำการ {contact.hours}</span>
              </p>
            ) : null}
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
                <Link href={item.href}>
                  <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href={PRIVACY_HREF}>
                <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
                นโยบายข้อมูลส่วนบุคคล (PDPA)
              </Link>
            </li>
            <li>
              <Link href={LOGIN_HREF}>
                <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
                เข้าสู่ระบบ
              </Link>
            </li>
          </ul>
        </nav>

        {social.length > 0 ? (
          <nav aria-labelledby="footer-social">
            <h2 id="footer-social" className={styles.footerHeading}>
              ติดตามเรา
            </h2>
            <ul className={`${styles.footerList} ${styles.socialList}`}>
              {social.map((s) => (
                <li key={s.href}>
                  <a href={s.href} rel="noopener noreferrer" className={styles.socialLink}>
                    {s.label}
                    <ArrowUpRight size={18} strokeWidth={2.5} aria-hidden="true" />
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
