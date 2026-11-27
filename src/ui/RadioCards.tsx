"use client";

import { useId } from "react";
import styles from "./RadioCards.module.css";

type Props<T extends string> = {
  name: string;
  /** คำถามของกลุ่มตัวเลือก */
  legend: string;
  value: T | null;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  error?: string;
  id?: string;
};

/** ตัวเลือกเป็นปุ่มใหญ่ (ใช้แทนรายการเลือกเมื่อมีไม่เกิน 6 ตัวเลือก) เป็น radio จริง ใช้คีย์บอร์ดและโปรแกรมอ่านจอได้ */
export function RadioCards<T extends string>({ name, legend, value, options, onChange, error, id }: Props<T>) {
  const errorId = useId();
  return (
    <fieldset id={id} tabIndex={id ? -1 : undefined} className={styles.group} aria-describedby={error ? errorId : undefined}>
      <legend className={styles.legend}>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={`${styles.card} ${value === option.value ? styles.checked : ""}`}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className={styles.input}
          />
          <span className={styles.text}>
            <span className={styles.label}>{option.label}</span>
            {option.hint ? <span className={styles.hint}>{option.hint}</span> : null}
          </span>
        </label>
      ))}
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
