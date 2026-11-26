import type { LucideIcon } from "lucide-react";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  variant?: "primary" | "secondary" | "destructive";
  /** ไอคอนต้องมีเสมอ และอยู่ข้างข้อความ (MASTER.md: ห้ามปุ่มที่มีแต่ไอคอน) */
  icon: LucideIcon;
  /** กำลังส่ง: ปุ่มหยุดทำงานเพื่อกันกดซ้ำ */
  pending?: boolean;
  /** ข้อความเป็นคำกริยา เช่น "บันทึกร่าง" ห้าม "ตกลง" */
  children: string;
};

export function Button({ variant = "primary", icon: Icon, pending = false, children, className, ...rest }: Props) {
  const classes = [styles.button, styles[variant], className].filter(Boolean).join(" ");
  const DisplayIcon = pending ? Loader2 : Icon;
  return (
    <button type="button" {...rest} className={classes} disabled={rest.disabled || pending} aria-busy={pending}>
      <DisplayIcon size={28} strokeWidth={2} aria-hidden="true" className={pending ? styles.spin : undefined} />
      <span>{children}</span>
    </button>
  );
}
