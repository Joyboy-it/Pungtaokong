import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./ListRow.module.css";

type Props = {
  href: string;
  title: string;
  subtitle?: string;
  /** จำนวนเงินที่จัดรูปแบบแล้ว (เช่น "12,500.00") หน่วย "บาท" ใส่ให้เอง */
  amount?: string;
  badge?: ReactNode;
  /** ธงเป็นข้อความสั้น ๆ */
  flags?: string[];
};

/** แถวรายการ (แทนตาราง) สูงอย่างน้อย 64px ทั้งแถวแตะได้ มีลูกศรชี้ว่าเปิดต่อได้ */
export function ListRow({ href, title, subtitle, amount, badge, flags }: Props) {
  return (
    <Link href={href} className={styles.row}>
      <span className={styles.main}>
        <span className={styles.title}>{title}</span>
        {subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
        {badge || (flags && flags.length > 0) ? (
          <span className={styles.meta}>
            {badge}
            {flags?.map((flag) => (
              <span key={flag} className={styles.flag}>
                {flag}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      {amount ? (
        <span className={styles.amount}>
          {amount} <span className={styles.unit}>บาท</span>
        </span>
      ) : null}
      <ChevronRight size={28} strokeWidth={2} aria-hidden="true" className={styles.chevron} />
    </Link>
  );
}
