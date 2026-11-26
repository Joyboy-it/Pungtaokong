import { ArrowLeft } from "lucide-react";
import { LinkButton } from "@/ui/LinkButton";
import styles from "./back-link.module.css";

/** ปุ่ม "ย้อนกลับ" มุมซ้ายบนของทุกหน้าที่อยู่ต่ำกว่าระดับบนสุด (MASTER.md: Layout and Navigation) */
export function BackLink({ href }: { href: string }) {
  return (
    <div className={styles.back}>
      <LinkButton href={href} icon={ArrowLeft} variant="secondary">
        ย้อนกลับ
      </LinkButton>
    </div>
  );
}
