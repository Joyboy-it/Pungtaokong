"use client";

import styles from "./AttachmentGrid.module.css";

type File = { id: string; fileName: string; kind: string; size: number; removed?: boolean };

type Props = {
  files: File[];
  viewHref: (id: string) => string;
  /** ส่งมาเมื่อผู้ใช้ถอดไฟล์ได้เท่านั้น (ร่าง) ไม่ส่ง = ไม่แสดงปุ่ม */
  onRemove?: (id: string) => void;
};

const IMAGE = /\.(jpe?g|png|gif|webp)$/i;

/** ไฟล์แนบเป็นชิ้นเล็ก: รูปหรือป้ายไฟล์ กดเพื่อเปิดดู และ "ถอดออก" เมื่อส่ง onRemove */
export function AttachmentGrid({ files, viewHref, onRemove }: Props) {
  if (files.length === 0) return <p className={styles.empty}>ยังไม่มีไฟล์แนบ</p>;
  return (
    <ul className={styles.grid}>
      {files.map((file) => {
        const href = viewHref(file.id);
        const image = IMAGE.test(file.fileName);
        return (
          <li key={file.id} className={file.removed ? styles.removedTile : styles.tile}>
            <a href={href} target="_blank" rel="noopener" className={styles.thumb} aria-label={`ดู ${file.fileName}`} title={file.fileName}>
              {image ? (
                <img src={href} alt="" />
              ) : (
                <span className={styles.fileMark}>ไฟล์</span>
              )}
              <span className={styles.caption}>{file.fileName}</span>
            </a>
            {file.removed ? <span className={styles.removed}>ถอดออกแล้ว</span> : null}
            {onRemove && !file.removed ? (
              <button type="button" className={styles.remove} aria-label={`ถอดออก ${file.fileName}`} onClick={() => onRemove(file.id)}>
                ถอดออก
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
