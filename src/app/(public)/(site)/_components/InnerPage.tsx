import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "../sections.module.css";
import { LotusCorners, Ornament } from "./Ornament";

type Props = {
  title: string;
  lead?: string;
  /** หน้าลูกมีปุ่มย้อนกลับที่ป้ายชัดเจนอยู่บนสุด */
  backHref?: string;
  children: ReactNode;
};

/** โครงหน้าภายในของเว็บสาธารณะ: ย้อนกลับ (ถ้ามี) หัวข้อ คำอธิบายสั้นหนึ่งบรรทัด แล้วเนื้อหา บนพื้นครีมเดียวกับหน้าเกี่ยวกับเรา */
export function InnerPage({ title, lead, backHref, children }: Props) {
  return (
    <main id="main" className={styles.innerPage}>
      <LotusCorners />
      <div className={styles.inner}>
        {backHref ? (
          <Link href={backHref} className={styles.back}>
            <ChevronLeft size={24} strokeWidth={2} aria-hidden="true" />
            ย้อนกลับ
          </Link>
        ) : null}
        <header className={styles.aboutHead}>
          <h1 className={styles.aboutTitle}>{title}</h1>
          <Ornament />
        </header>
        {lead ? <p className={`${styles.helper} ${styles.innerLead}`}>{lead}</p> : null}
        {children}
      </div>
    </main>
  );
}
