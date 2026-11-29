import { Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "./Button";
import { TextField } from "./TextField";
import styles from "./StatusTabs.module.css";

export type StatusTab = { label: string; icon: LucideIcon; href: string; count?: number; active: boolean };

export type StatusTabsSearch = {
  /** ปลายทางของฟอร์มค้นหา (GET) */
  action: string;
  /** ป้ายชื่อช่องพิมพ์ เช่น "ค้นหาชื่อหรือเลขที่" */
  label: string;
  /** คำค้นปัจจุบัน ถ้ามีช่องค้นหาจะเปิดค้างไว้ */
  q: string;
  /** ตัวกรองอื่นที่ต้องส่งต่อไปด้วย เช่น { status: "posted" } */
  hidden?: Record<string, string>;
};

/**
 * แท็บสถานะของหน้ารายการ ทรงแท็บแฟ้มวางบนเส้นสีน้ำเงิน แท็บที่เลือกเป็นสีน้ำเงิน มีไอคอน คำ และจำนวน
 * ด้านขวามีปุ่มค้นหา (ฟอร์ม GET ใช้ได้แม้สคริปต์ยังโหลดไม่เสร็จ) กฎการใช้อยู่ใน MASTER.md หัวข้อ "Status tabs"
 */
export function StatusTabs({
  label,
  tabs,
  search,
  toolbar,
  attached = false,
}: {
  label: string;
  tabs: StatusTab[];
  search?: StatusTabsSearch;
  /** ปุ่มด้านขวาที่หน้าจัดเอง เช่น ปุ่มค้นหาที่เปิดหน้าต่าง */
  toolbar?: ReactNode;
  attached?: boolean;
}) {
  return (
    <div className={[styles.bar, attached ? styles.attached : null].filter(Boolean).join(" ")}>
      <nav className={styles.tabs} aria-label={label}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link key={tab.label} href={tab.href} className={styles.tab} aria-current={tab.active ? "page" : undefined}>
              <Icon size={22} strokeWidth={2} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.count === undefined ? null : <span className={styles.count}>{tab.count}</span>}
            </Link>
          );
        })}
      </nav>
      {toolbar ? <div className={styles.tool}>{toolbar}</div> : null}
      {search && !toolbar ? (
        <details className={styles.search} {...(search.q ? { open: true } : {})}>
          <summary>
            <Search size={22} strokeWidth={2} aria-hidden="true" />
            ค้นหา
          </summary>
          <form method="get" action={search.action} role="search" className={styles.form}>
            {Object.entries(search.hidden ?? {}).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <div className={styles.field}>
              <TextField name="q" label={search.label} defaultValue={search.q} autoComplete="off" />
            </div>
            <Button type="submit" icon={Search} variant="secondary">
              ค้นหา
            </Button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
