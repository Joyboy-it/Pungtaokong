import { useId } from "react";
import type { SelectHTMLAttributes } from "react";
import styles from "./TextField.module.css";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  /** ป้ายชื่อที่มองเห็นเสมอ */
  label: string;
  options: { value: string; label: string }[];
  /** คำอธิบายว่าควรเลือกอย่างไร */
  helper?: string;
  /** ข้อความผิดพลาดที่บอกวิธีแก้ ภาษาไทยทั่วไป */
  error?: string;
};

/** ช่องเลือกจากรายการ หน้าตาและขนาดเดียวกับ TextField (ใช้สไตล์ร่วมกัน) */
export function SelectField({ label, options, helper, error, id, ...rest }: Props) {
  const generated = useId();
  const selectId = id ?? generated;
  const helperId = `${selectId}-helper`;
  const errorId = `${selectId}-error`;
  const describedBy = [error ? errorId : null, helper ? helperId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={styles.field}>
      <label htmlFor={selectId} className={styles.label}>
        {label}
      </label>
      {helper ? (
        <p id={helperId} className={styles.helper}>
          {helper}
        </p>
      ) : null}
      <select
        {...rest}
        id={selectId}
        className={[styles.input, error ? styles.invalid : null].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
