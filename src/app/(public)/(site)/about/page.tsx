import { BookOpen, Eye, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LotusCorners, Ornament } from "../_components/Ornament";
import { getConfig } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "เกี่ยวกับเรา",
  description: "ประวัติ วิสัยทัศน์ พันธกิจ คณะกรรมการ ทีมงาน และการจดทะเบียนของมูลนิธิ",
};

function AboutCard({ id, title, icon: Icon, children }: { id: string; title: string; icon: LucideIcon; children: ReactNode }) {
  const headingId = `${id}-title`;
  return (
    <section id={id} className={styles.aboutCard} aria-labelledby={headingId}>
      <span className={styles.aboutIcon}>
        <Icon size={26} strokeWidth={2} aria-hidden="true" />
      </span>
      <div>
        <h2 id={headingId}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export default async function AboutPage() {
  const { about } = await getConfig();
  const hasFacts = Boolean(about.history || about.vision || about.mission.length > 0 || about.board || about.team);
  return (
    <main id="main" className={styles.aboutPage}>
      <LotusCorners />
      <div className={styles.aboutInner}>
        <header className={styles.aboutHead}>
          <h1 className={styles.aboutTitle}>เกี่ยวกับเรา</h1>
          <Ornament />
        </header>
        {hasFacts ? (
          <div className={styles.aboutGrid}>
            {about.history ? (
              <AboutCard id="history" title="ประวัติ" icon={BookOpen}>
                <p className={styles.boardText}>{about.history}</p>
              </AboutCard>
            ) : null}
            {about.vision || about.mission.length > 0 ? (
              <AboutCard id="vision" title="วิสัยทัศน์และพันธกิจ" icon={Eye}>
                {about.vision ? <p className={styles.boardText}>{about.vision}</p> : null}
                {about.mission.length > 0 ? (
                  <ul className={styles.aboutList}>
                    {about.mission.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </AboutCard>
            ) : null}
            {about.board ? (
              <AboutCard id="board" title="คณะกรรมการ" icon={Users}>
                <p className={styles.boardText}>{about.board}</p>
              </AboutCard>
            ) : null}
            {about.team ? (
              <AboutCard id="team" title="ทีมงาน" icon={UserRound}>
                <p className={styles.boardText}>{about.team}</p>
              </AboutCard>
            ) : null}
          </div>
        ) : null}
        {about.licenseMediaId || about.deedMediaId ? (
          <section id="license" className={styles.licenseBlock} aria-labelledby="about-license">
            <h2 id="about-license" className={styles.licenseTitle}>
              ใบอนุญาตและการจดทะเบียน
            </h2>
            <div className={styles.licenseStage}>
              {about.licenseMediaId ? (
                <div className={styles.licenseFrame}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า */}
                  <img src={`/media/${about.licenseMediaId}`} alt="ใบอนุญาตจัดตั้งมูลนิธิ" className={styles.licenseImage} />
                </div>
              ) : null}
              {about.deedMediaId ? (
                <div className={styles.licenseFrame}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media ที่ตรวจสิทธิ์เอง ไม่ทราบขนาดล่วงหน้า */}
                  <img src={`/media/${about.deedMediaId}`} alt="โฉนดที่ดินของมูลนิธิ" className={styles.licenseImage} />
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
