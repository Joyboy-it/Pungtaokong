import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MotionController } from "../home-test/_components/MotionController";
import { enter } from "../home-test/reveal";
import motion from "../page-motion.module.css";
import styles from "../sections.module.css";
import { LotusCorners, Ornament } from "./Ornament";

type Props = {
  title: string;
  lead?: string;
  /** หน้าลูกมีปุ่มย้อนกลับที่ป้ายชัดเจนอยู่บนสุด */
  backHref?: string;
  /** กว้างได้ถึง 1600px สำหรับเนื้อหาที่ต้องการพื้นที่มาก เช่น หน้าอ่านหนังสือ */
  wide?: boolean;
  /** เปิดเอฟเฟกต์เปิดหน้าและเลื่อนถึงแล้วเล่นแบบหน้าแรก (หน้าที่ใช้ต้องใส่ reveal() ให้เนื้อหาเอง) */
  animated?: boolean;
  children: ReactNode;
};

/** โครงหน้าภายในของเว็บสาธารณะ: ย้อนกลับ (ถ้ามี) หัวข้อ คำอธิบายสั้นหนึ่งบรรทัด แล้วเนื้อหา บนพื้นครีมเดียวกับหน้าเกี่ยวกับเรา */
export function InnerPage({ title, lead, backHref, wide, animated, children }: Props) {
  return (
    <main
      id="main"
      className={animated ? `${styles.innerPage} ${motion.motion}` : styles.innerPage}
      data-motion={animated ? "js" : undefined}
      data-frame={animated ? "wide" : undefined}
    >
      {animated ? <MotionController /> : null}
      <LotusCorners />
      <div className={wide ? `${styles.inner} ${styles.innerWide}` : styles.inner}>
        {backHref ? (
          <Link href={backHref} className={styles.back}>
            <ChevronLeft size={24} strokeWidth={2} aria-hidden="true" />
            ย้อนกลับ
          </Link>
        ) : null}
        <header className={styles.aboutHead} {...(animated ? enter() : {})}>
          <h1 className={styles.aboutTitle}>{title}</h1>
          <Ornament />
        </header>
        {lead ? (
          <p className={`${styles.helper} ${styles.innerLead}`} {...(animated ? enter(1) : {})}>
            {lead}
          </p>
        ) : null}
        {children}
      </div>
    </main>
  );
}
