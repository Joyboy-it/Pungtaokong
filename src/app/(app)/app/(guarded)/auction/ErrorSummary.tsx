import type { Ref } from "react";
import styles from "./auction.module.css";

export type FieldProblem = { id: string; message: string };

/** สรุปข้อผิดพลาดบนฟอร์ม โฟกัสได้ แต่ละข้อลิงก์ไปช่องที่ผิด (ข้อความใต้ช่องยังอยู่ด้วย) */
export function ErrorSummary({ problems, summaryRef }: { problems: FieldProblem[]; summaryRef: Ref<HTMLDivElement> }) {
  if (problems.length === 0) return null;
  return (
    <div ref={summaryRef} tabIndex={-1} role="alert" className={styles.errorSummary}>
      <p className={styles.errorSummaryTitle}>กรุณาแก้ {problems.length} ข้อก่อนบันทึก</p>
      <ul>
        {problems.map((problem) => (
          <li key={problem.id}>
            <a
              href={`#${problem.id}`}
              onClick={(event) => {
                event.preventDefault();
                const target = document.getElementById(problem.id);
                target?.focus();
                target?.scrollIntoView({ block: "center" });
              }}
            >
              {problem.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
