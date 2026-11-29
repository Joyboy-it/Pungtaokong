import type { ReactNode } from "react";
import { BackLink } from "./BackLink";
import styles from "./page-head.module.css";

/**
 * แถบหัวของหน้าในระบบ: ย้อนกลับชิดซ้าย ชื่อกับคำอธิบายสองบรรทัดกึ่งกลาง ปุ่มทำงานชิดขวา
 * ใช้ซ้ำแทนการวาง BackLink กับ h1 แยกกัน
 */
export function PageHead({
  backHref,
  title,
  description,
  footnote,
  action,
}: {
  backHref: string;
  title: string;
  description?: ReactNode;
  /** ข้อความต่อท้ายในแถบเดียวกัน เช่น คำขอบคุณ */
  footnote?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className={styles.bar}>
      <BackLink href={backHref} className={styles.back} />
      <div className={styles.copy}>
        <h1>{title}</h1>
        {typeof description === "string" ? <p>{description}</p> : description}
        {footnote ? <div className={styles.note}>{footnote}</div> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </header>
  );
}
