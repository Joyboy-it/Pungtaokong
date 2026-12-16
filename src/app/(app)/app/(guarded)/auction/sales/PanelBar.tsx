import type { LucideIcon } from "lucide-react";
import styles from "./sale-counter.module.css";

type Props = {
  id: string;
  icon: LucideIcon;
  title: string;
  /** ข้อความสั้นชิดขวา เช่น จำนวนรายการ */
  aside?: string;
  tone?: "blue" | "green";
};

/** แถบหัวการ์ดสีของหน้าขายประมูล: ไอคอน ชื่อ และข้อความสั้นชิดขวา (ตัวอักษรขาวบนพื้นเข้ม) */
export function PanelBar({ id, icon: Icon, title, aside, tone = "blue" }: Props) {
  return (
    <div className={`${styles.band} ${tone === "green" ? styles.bandGreen : styles.bandBlue}`}>
      <span className={styles.bandIcon}>
        <Icon size={26} strokeWidth={2} aria-hidden="true" />
      </span>
      <h2 id={id} className={styles.bandTitle}>
        {title}
      </h2>
      {aside ? <span className={styles.bandCount}>{aside}</span> : null}
    </div>
  );
}
