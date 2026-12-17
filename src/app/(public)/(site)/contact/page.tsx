import type { Metadata } from "next";
import { InnerPage } from "../_components/InnerPage";
import { MapEmbed } from "../_components/MapEmbed";
import { readEmbedConsent } from "../consent.server";
import { reveal } from "../home-test/reveal";
import { getConfig } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "ติดต่อเรา",
  description: "ที่อยู่ เบอร์โทรศัพท์ อีเมล และช่องทางติดต่อมูลนิธิ",
};

export default async function ContactPage() {
  const [{ contact, social }, consent] = await Promise.all([getConfig(), readEmbedConsent()]);
  const rows: { label: string; value: string; num?: boolean }[] = [
    { label: "ที่อยู่", value: contact.address },
    { label: "โทรศัพท์", value: contact.phone, num: true },
    { label: "อีเมล", value: contact.email },
    { label: "เวลาทำการ", value: contact.hours },
    { label: "LINE OA", value: contact.lineOa },
  ].filter((row) => row.value !== "");
  const mapUrl = contact.mapUrl;
  return (
    <InnerPage animated title="ติดต่อเรา" lead="สอบถามข้อมูล สมัครอาสาสมัคร หรือติดต่อเป็นพันธมิตร">
      <section className={styles.panel} aria-labelledby="contact-details" {...reveal("up")}>
        <h2 id="contact-details">ช่องทางติดต่อ</h2>
        {rows.length > 0 ? (
          <dl className={styles.dl}>
            {rows.map((row) => (
              <div key={row.label} style={{ display: "contents" }}>
                <dt>{row.label}</dt>
                <dd className={row.num ? styles.num : undefined}>{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : mapUrl ? null : (
          <p>ยังไม่มีข้อมูลติดต่อ</p>
        )}
        {mapUrl ? (
          <MapEmbed
            allowFullScreen
            allowed={consent.status === "set" && consent.maps}
            className={styles.map}
            facebook={consent.status === "set" && consent.facebook}
            frameClassName={styles.mapFrame}
            mapUrl={mapUrl}
          />
        ) : null}
        {social.length > 0 ? (
          <ul>
            {social.map((s) => (
              <li key={s.href}>
                <a href={s.href} rel="noopener noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </InnerPage>
  );
}