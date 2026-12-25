import type { Metadata } from "next";
import { connection } from "next/server";
import { ConsentNotice } from "./_components/ConsentNotice";
import { SiteFooter } from "./_components/SiteFooter";
import { SiteHeader } from "./_components/SiteHeader";
import { readEmbedConsent } from "./consent.server";
import { getConfig } from "./site-data";
import styles from "./site.module.css";

/** ชื่อ คำอธิบาย และไอคอนแท็บมาจากข้อมูลมูลนิธิที่ตั้งไว้ในหลังบ้าน (ไอคอนแท็บใช้โลโก้เมื่อมี) */
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { identity } = await getConfig();
  return {
    title: { default: identity.name, template: `%s | ${identity.name}` },
    description: identity.tagline,
    ...(identity.logoSrc ? { icons: { icon: identity.logoSrc } } : {}),
    openGraph: {
      type: "website",
      siteName: identity.name,
      locale: "th_TH",
      title: identity.name,
      description: identity.tagline,
    },
  };
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  // อ่านเนื้อหาจากฐานข้อมูลตอนมีคนเข้าชม (ผ่านแคชที่ล้างเมื่อเผยแพร่) ไม่สร้างหน้าตายตัวตอน build
  await connection();
  const [config, consent] = await Promise.all([getConfig(), readEmbedConsent()]);
  return (
    <div className={styles.site}>
      <a href="#main" className={styles.skip}>
        ข้ามไปที่เนื้อหา
      </a>
      <SiteHeader identity={config.identity} />
      {consent.status === "unknown" && (config.facebook !== null || config.contact.mapUrl !== null) ? (
        <ConsentNotice facebook={config.facebook !== null} maps={config.contact.mapUrl !== null} youtube />
      ) : null}
      {children}
      <SiteFooter
        config={config}
        facebookAllowed={consent.status === "set" && consent.facebook}
        mapsAllowed={consent.status === "set" && consent.maps}
      />
    </div>
  );
}
