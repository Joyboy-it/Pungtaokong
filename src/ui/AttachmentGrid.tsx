"use client";

import { Eye, FileText, Trash2 } from "lucide-react";
import styles from "./AttachmentGrid.module.css";

type File = { id: string; fileName: string; kind: string; size: number; removed?: boolean };

type Props = {
  files: File[];
  viewHref: (id: string) => string;
  /** ส่งมาเมื่อผู้ใช้ถอดไฟล์ได้เท่านั้น (ร่าง) ไม่ส่ง = ไม่แสดงปุ่ม */
  onRemove?: (id: string) => void;
};

const KIND_LABEL: Record<string, string> = {
  receipt: "ใบเสร็จ",
  invoice: "ใบแจ้งหนี้",
  quote: "ใบเสนอราคา",
  payment_proof: "หลักฐานการจ่าย",
  other: "เอกสารอื่น",
};

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** ไฟล์แนบเป็นการ์ด: ชื่อ ประเภท ขนาด ปุ่ม "ดู" เสมอ และ "ถอดออก" เฉพาะเมื่อส่ง onRemove */
export function AttachmentGrid({ files, viewHref, onRemove }: Props) {
  if (files.length === 0) return <p className={styles.empty}>ยังไม่มีไฟล์แนบ</p>;
  return (
    <ul className={styles.grid}>
      {files.map((file) => (
        <li key={file.id} className={styles.item}>
          <FileText size={28} strokeWidth={2} aria-hidden="true" className={styles.icon} />
          <div className={styles.info}>
            <span className={styles.name}>{file.fileName}</span>
            <span className={styles.meta}>{KIND_LABEL[file.kind] ?? KIND_LABEL.other}</span>
            <span className={styles.meta}>{formatSize(file.size)}</span>
            {file.removed ? <span className={styles.removed}>ถอดออกแล้ว</span> : null}
          </div>
          <div className={styles.actions}>
            <a
              href={viewHref(file.id)}
              target="_blank"
              rel="noopener"
              className={styles.action}
              aria-label={`ดู ${file.fileName}`}
            >
              <Eye size={24} strokeWidth={2} aria-hidden="true" />
              <span>ดู</span>
            </a>
            {onRemove && !file.removed ? (
              <button
                type="button"
                className={styles.action}
                aria-label={`ถอดออก ${file.fileName}`}
                onClick={() => onRemove(file.id)}
              >
                <Trash2 size={24} strokeWidth={2} aria-hidden="true" />
                <span>ถอดออก</span>
              </button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
