import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "../../expenses.module.css";

type Props = {
  id: string;
  icon: LucideIcon;
  tone: "blue" | "green" | "amber" | "violet" | "rose";
  title: string;
  hint?: string;
  /** ข้อความสั้นชิดขวา เช่น จำนวนรายการ */
  aside?: string;
  /** ตัวควบคุมชิดขวาของหัวการ์ด เช่น ช่องไม่มีหลักฐาน */
  trailing?: ReactNode;
};

/** หัวการ์ดของหน้าบันทึกรายจ่าย: ไอคอนสี ชื่อ และคำอธิบายหนึ่งบรรทัด */
export function PanelHead({ id, icon: Icon, tone, title, hint, aside, trailing }: Props) {
  return (
    <div className={styles.panelHead}>
      <span className={styles.panelIcon} data-tone={tone}>
        <Icon size={28} strokeWidth={2} aria-hidden="true" />
      </span>
      <div className={styles.panelTitle}>
        <h2 id={id}>{title}</h2>
        {hint ? <p>{hint}</p> : null}
      </div>
      {aside ? <span className={styles.count}>{aside}</span> : null}
      {trailing ? <div className={styles.headAside}>{trailing}</div> : null}
    </div>
  );
}
