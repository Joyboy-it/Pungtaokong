import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import styles from "../sections.module.css";

/** แบ่งหน้าของหน้ารายการเต็ม ใช้ลิงก์ธรรมดา (ใช้ได้แม้สคริปต์ยังไม่โหลด) ไม่แสดงถ้ามีหน้าเดียว */
export function Pager({
  basePath,
  page,
  total,
  pageSize,
  query,
}: {
  basePath: string;
  page: number;
  total: number;
  pageSize: number;
  query?: Record<string, string>;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last <= 1) return null;
  const href = (n: number) => {
    const params = new URLSearchParams();
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value) params.set(key, value);
      }
    }
    if (n > 1) params.set("page", String(n));
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  return (
    <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
      {page > 1 ? (
        <Link href={href(page - 1)} className={styles.more}>
          <ChevronLeft size={24} strokeWidth={2} aria-hidden="true" />
          หน้าก่อนหน้า
        </Link>
      ) : null}
      <span>
        หน้า {page} จาก {last}
      </span>
      {page < last ? (
        <Link href={href(page + 1)} className={styles.more}>
          หน้าถัดไป
          <ChevronRight size={24} strokeWidth={2} aria-hidden="true" />
        </Link>
      ) : null}
    </nav>
  );
}

/** เลขหน้าจากพารามิเตอร์ ?page= ค่าที่ผิดรูปแบบถือเป็นหน้า 1 */
export function pageNumber(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}
