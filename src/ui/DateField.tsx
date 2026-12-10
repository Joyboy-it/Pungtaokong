"use client";

import { CalendarDays } from "lucide-react";
import { bangkokDate, formatThaiDate } from "@/lib/time";
import { Button } from "./Button";
import { TextField } from "./TextField";
import styles from "./DateField.module.css";

type Props = {
  label: string;
  /** YYYY-MM-DD หรือว่าง */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  helper?: string;
  id?: string;
  /** ปุ่มวันนี้/เมื่อวาน ค่าเริ่มต้นแสดง หน้าฟอร์มที่อยากประหยัดแถวส่ง false */
  shortcuts?: boolean;
  /** แสดงวันที่พุทธศักราชซ้ำใต้ช่อง ปิดเมื่อช่องวันที่แสดงวันที่อยู่แล้ว */
  echo?: boolean;
  /** ป้ายกับช่องวันที่อยู่แถวเดียวกัน */
  inline?: boolean;
};

const DAY_MS = 86_400_000;

/** ช่องวันที่พร้อมปุ่มลัด "วันนี้" "เมื่อวาน" และบอกวันที่ที่เลือกแบบพุทธศักราชใต้ช่อง (วันที่ตามเวลาไทย) */
export function DateField({ label, value, onChange, error, helper, id, shortcuts = true, echo = true, inline = false }: Props) {
  const shown = echo && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatThaiDate(new Date(`${value}T12:00:00+07:00`)) : null;
  return (
    <div className={[styles.wrapper, inline ? styles.inline : null].filter(Boolean).join(" ")}>
      <TextField id={id} type="date" label={label} helper={helper} error={error} inline={inline} value={value} onChange={(e) => onChange(e.target.value)} />
      {shown ? <p className={styles.echo}>{shown}</p> : null}
      {shortcuts ? (
        <div className={styles.quick}>
          <Button variant="secondary" icon={CalendarDays} onClick={() => onChange(bangkokDate(new Date()))}>
            วันนี้
          </Button>
          <Button variant="secondary" icon={CalendarDays} onClick={() => onChange(bangkokDate(new Date(Date.now() - DAY_MS)))}>
            เมื่อวาน
          </Button>
        </div>
      ) : null}
    </div>
  );
}
