import styles from "./StepProgress.module.css";

/** ความคืบหน้าเป็นข้อความ "ขั้นที่ n จาก m" (ไม่ใช้แถบอย่างเดียว) */
export function StepProgress({ current, total, labels }: { current: number; total: number; labels?: string[] }) {
  const label = labels?.[current - 1];
  return (
    <div className={styles.progress} aria-live="polite">
      <p className={styles.count}>{`ขั้นที่ ${current} จาก ${total}`}</p>
      {label ? <p className={styles.label}>{label}</p> : null}
    </div>
  );
}
