import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import styles from "./back-link.module.css";

/** ปุ่ม "ย้อนกลับ" มุมซ้ายบนของทุกหน้าที่อยู่ต่ำกว่าระดับบนสุด */
export function BackLink({ href, className }: { href: string; className?: string }) {
  return (
    <div className={[styles.back, className].filter(Boolean).join(" ")}>
      <Link href={href} className={styles.link}>
        <span className={styles.mark} aria-hidden="true">
          <ArrowLeft size={22} strokeWidth={2.25} />
        </span>
        ย้อนกลับ
      </Link>
    </div>
  );
}
