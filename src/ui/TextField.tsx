import { useId } from "react";
import type { InputHTMLAttributes } from "react";
import styles from "./TextField.module.css";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  /** ป้ายชื่อที่มองเห็นเสมอ (ห้ามใช้ placeholder แทน) */
  label: string;
  /** คำอธิบายรูปแบบที่ควรกรอก */
  helper?: string;
  /** ข้อความผิดพลาดที่บอกวิธีแก้ ภาษาไทยทั่วไป */
  error?: string;
  /** บนคอมซ่อนป้ายและคำอธิบายเมื่อมีหัวคอลัมน์แล้ว ป้ายยังอยู่ให้อุปกรณ์อ่านจอ */
  compact?: boolean;
  /** ป้ายกับช่องอยู่แถวเดียวกัน ข้อผิดพลาดยังอยู่แถวล่าง */
  inline?: boolean;
};

export function TextField({ label, helper, error, id, compact = false, inline = false, ...rest }: Props) {
  const generated = useId();
  const inputId = id ?? generated;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy = [error ? errorId : null, helper ? helperId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={[styles.field, compact ? styles.compact : null, inline ? styles.inline : null].filter(Boolean).join(" ")}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      {helper ? (
        <p id={helperId} className={styles.helper}>
          {helper}
        </p>
      ) : null}
      <input
        {...rest}
        id={inputId}
        className={[styles.input, error ? styles.invalid : null].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
