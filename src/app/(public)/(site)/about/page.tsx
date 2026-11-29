import type { Metadata } from "next";
import { InnerPage } from "../_components/InnerPage";
import { getConfig } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "เกี่ยวกับเรา",
  description: "ประวัติ วิสัยทัศน์ พันธกิจ คณะกรรมการ ทีมงาน และการจดทะเบียนของมูลนิธิ",
};

export default async function AboutPage() {
  const { about } = await getConfig();
  return (
    <InnerPage title="เกี่ยวกับเรา" lead="ประวัติ วิสัยทัศน์ คณะกรรมการ และการจดทะเบียนของมูลนิธิ">
      {about.history ? (
        <section id="history" className={styles.panel} aria-labelledby="about-history">
          <h2 id="about-history">ประวัติ</h2>
          <p className={styles.boardText}>{about.history}</p>
        </section>
      ) : null}
      {about.vision || about.mission.length > 0 ? (
        <section id="vision" className={styles.panel} aria-labelledby="about-vision">
          <h2 id="about-vision">วิสัยทัศน์และพันธกิจ</h2>
          {about.vision ? <p className={styles.boardText}>{about.vision}</p> : null}
          {about.mission.length > 0 ? (
            <ul>
              {about.mission.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {about.board ? (
        <section id="board" className={styles.panel} aria-labelledby="about-board">
          <h2 id="about-board">คณะกรรมการ</h2>
          <p className={styles.boardText}>{about.board}</p>
        </section>
      ) : null}
      {about.team ? (
        <section id="team" className={styles.panel} aria-labelledby="about-team">
          <h2 id="about-team">ทีมงาน</h2>
          <p className={styles.boardText}>{about.team}</p>
        </section>
      ) : null}
      {about.license ? (
        <section id="license" className={styles.panel} aria-labelledby="about-license">
          <h2 id="about-license">ใบอนุญาตและการจดทะเบียน</h2>
          <p className={styles.boardText}>{about.license}</p>
        </section>
      ) : null}
    </InnerPage>
  );
}