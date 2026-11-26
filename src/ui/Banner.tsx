import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./Banner.module.css";

type Tone = "success" | "error" | "warning";

const ICONS = { success: CheckCircle2, error: OctagonAlert, warning: AlertTriangle } as const;

/** ข้อความแจ้งผลที่ไม่หายเอง ใช้ไอคอนร่วมกับข้อความ ไม่ใช้สีอย่างเดียว */
export function Banner({ tone, children }: { tone: Tone; children: ReactNode }) {
  const Icon = ICONS[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`${styles.banner} ${styles[tone]}`}>
      <Icon size={28} strokeWidth={2} aria-hidden="true" className={styles.icon} />
      <div>{children}</div>
    </div>
  );
}
