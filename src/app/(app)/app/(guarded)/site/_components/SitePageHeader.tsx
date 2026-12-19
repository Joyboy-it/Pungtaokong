import { ArrowLeft } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./studio.module.css";

export type HeaderTone = "brand" | "emerald" | "blue" | "amber" | "violet" | "rose" | "indigo";

/** ส่วนหัวของแต่ละหน้าในสตูดิโอ /app/site พร้อมปุ่มย้อนกลับ ไอคอนหมวด และปุ่มทำงานด้านขวา */
export function SitePageHeader({
  backHref,
  backLabel = "ย้อนกลับ",
  title,
  description,
  icon: Icon,
  tone = "brand",
  meta,
  actions,
}: {
  backHref?: string;
  backLabel?: string;
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: HeaderTone;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      {backHref ? (
        <div className={styles.pageHeaderTop}>
          <Link href={backHref} className={styles.breadcrumbBack}>
            <ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        </div>
      ) : null}
      <div className={styles.pageHeaderMain}>
        <div className={styles.pageHeaderTitleWrap}>
          {Icon ? (
            <span className={styles.pageHeaderIcon} data-tone={tone} aria-hidden="true">
              <Icon size={22} strokeWidth={1.9} />
            </span>
          ) : null}
          <div className={styles.pageHeaderCopy}>
            <h1>{title}</h1>
            {description ? (
              typeof description === "string" ? <p className={styles.pageHeaderDesc}>{description}</p> : description
            ) : null}
            {meta ? <div className={styles.pageHeaderMeta}>{meta}</div> : null}
          </div>
        </div>
        {actions ? <div className={styles.pageHeaderActions}>{actions}</div> : null}
      </div>
    </header>
  );
}
