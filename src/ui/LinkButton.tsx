import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import styles from "./Button.module.css";

type Props = {
  href: string;
  variant?: "primary" | "secondary";
  icon: LucideIcon;
  /** เปิดในแท็บใหม่ (ไม่ส่งต่อข้อมูลอ้างอิง) ใช้เมื่อไปดูเว็บสาธารณะโดยไม่ทิ้งหน้าหลังบ้าน */
  newTab?: boolean;
  /** ข้อความเป็นคำกริยา เช่น "เข้าสู่ระบบ" */
  children: string;
};

/** ลิงก์ที่หน้าตาและขนาดเท่าปุ่ม (ใช้เมื่อไปหน้าอื่น ไม่ใช่ทำคำสั่ง) */
export function LinkButton({ href, variant = "primary", icon: Icon, newTab = false, children }: Props) {
  return (
    <Link
      href={href}
      className={[styles.button, styles[variant]].join(" ")}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer", "aria-label": `${children} (เปิดแท็บใหม่)` } : {})}
    >
      <Icon size={28} strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </Link>
  );
}
