import { HeartHandshake } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { SiteFooter } from "./_components/SiteFooter";
import { SiteHeader } from "./_components/SiteHeader";
import { FOUNDATION_NAME, TAGLINE } from "./content";
import { getConfig } from "./site-data";
import { DONATE_HREF } from "./site-nav";
import styles from "./site.module.css";

export const metadata: Metadata = {
  title: { default: FOUNDATION_NAME, template: `%s | ${FOUNDATION_NAME}` },
  description: TAGLINE,
  openGraph: {
    type: "website",
    siteName: FOUNDATION_NAME,
    locale: "th_TH",
    title: FOUNDATION_NAME,
    description: TAGLINE,
  },
};

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  // อ่านเนื้อหาจากฐานข้อมูลตอนมีคนเข้าชม (ผ่านแคชที่ล้างเมื่อเผยแพร่) ไม่สร้างหน้าตายตัวตอน build
  await connection();
  const config = await getConfig();
  return (
    <div className={styles.site}>
      <a href="#main" className={styles.skip}>
        ข้ามไปที่เนื้อหา
      </a>
      <SiteHeader />
      {children}
      <SiteFooter config={config} />
      <div className={styles.donateBar}>
        <Link href={DONATE_HREF} className={styles.donate}>
          <HeartHandshake size={28} strokeWidth={2} aria-hidden="true" />
          <span>บริจาค</span>
        </Link>
      </div>
    </div>
  );
}
