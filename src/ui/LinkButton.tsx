import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import styles from "./Button.module.css";

type Props = {
  href: string;
  variant?: "primary" | "secondary";
  icon: LucideIcon;
  /** ข้อความเป็นคำกริยา เช่น "เข้าสู่ระบบ" */
  children: string;
};

/** ลิงก์ที่หน้าตาและขนาดเท่าปุ่ม (ใช้เมื่อไปหน้าอื่น ไม่ใช่ทำคำสั่ง) */
export function LinkButton({ href, variant = "primary", icon: Icon, children }: Props) {
  return (
    <Link href={href} className={[styles.button, styles[variant]].join(" ")}>
      <Icon size={28} strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </Link>
  );
}
