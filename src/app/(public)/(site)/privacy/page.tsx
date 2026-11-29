import type { Metadata } from "next";
import { Banner } from "@/ui/Banner";
import { InnerPage } from "../_components/InnerPage";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "นโยบายข้อมูลส่วนบุคคล",
  description: "นโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA) ของมูลนิธิ",
};

export default function PrivacyPage() {
  return (
    <InnerPage title="นโยบายข้อมูลส่วนบุคคล" lead="การคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA)">
      <Banner tone="warning">
        ข้อความในหน้านี้เป็นโครงตัวอย่าง ต้องให้ผู้เชี่ยวชาญด้านกฎหมายของมูลนิธิตรวจและแก้ไขก่อนเผยแพร่จริง
      </Banner>
      <section className={`${styles.panel} ${styles.prose}`} aria-labelledby="privacy-collect">
        <h2 id="privacy-collect">ข้อมูลที่เก็บ</h2>
        <p>
          ขณะนี้เว็บไซต์ส่วนที่เปิดให้ทุกคนไม่มีแบบฟอร์มและไม่เก็บข้อมูลส่วนบุคคลของผู้เยี่ยมชม
          ระบบเก็บเฉพาะคุกกี้ที่จำเป็นต่อการทำงาน เช่น การเข้าสู่ระบบของเจ้าหน้าที่
        </p>
      </section>
      <section className={`${styles.panel} ${styles.prose}`} aria-labelledby="privacy-rights">
        <h2 id="privacy-rights">สิทธิของเจ้าของข้อมูล</h2>
        <p>หากมีคำถามเกี่ยวกับข้อมูลส่วนบุคคล ติดต่อมูลนิธิได้ที่หน้าติดต่อเรา</p>
      </section>
    </InnerPage>
  );
}
