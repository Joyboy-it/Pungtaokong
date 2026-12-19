"use client";

import { FilePlus2, History, X } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./treasury-overview.module.css";

type Props = {
  canCreate: boolean;
  count?: number;
  pendingCount?: number;
  children: ReactNode;
};

/** ปุ่มยอดยกมาที่หัวหน้า กดแล้วเปิดรายการใน popup ลอยกลางจอผ่าน portal */
export function OpeningPopup({ canCreate, count = 0, pendingCount = 0, children }: Props) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className={styles.openingBtn}
        aria-label="ยอดยกมา"
        onClick={() => setOpen(true)}
      >
        <History size={17} strokeWidth={2} aria-hidden="true" />
        <span>ยอดยกมา</span>
        {count > 0 ? (
          <span
            className={[styles.openingCount, pendingCount > 0 ? styles.openingCountWarn : null].filter(Boolean).join(" ")}
            aria-hidden="true"
          >
            {count}
          </span>
        ) : null}
      </button>
      {open
        ? createPortal(
            <div
              className={styles.modalBackdrop}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className={`${styles.modalDialog} ${styles.openingDialog}`}
                onKeyDown={onKeyDown}
              >
                <div className={styles.modalHead}>
                  <div className={styles.modalTitleGroup}>
                    <span className={styles.modalIconBlue} aria-hidden="true">
                      <History size={20} strokeWidth={2.2} />
                    </span>
                    <div>
                      <h2 id={titleId} className={styles.modalTitle}>
                        ยอดยกมา
                      </h2>
                      <p className={styles.modalSubtitle}>ยอดตั้งต้นของแต่ละบัญชี ต้องบันทึกบัญชีแล้วจึงรับจ่ายเงินได้</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.modalCloseIcon}
                    onClick={() => setOpen(false)}
                    aria-label="ปิด"
                  >
                    <X size={18} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>

                <div className={styles.modalBody}>
                  {canCreate ? (
                    <div className={styles.openingBar}>
                      <span className={styles.statNote}>
                        {count > 0 ? `ทั้งหมด ${count} รายการ` : "ยังไม่มีรายการตั้งต้น"}
                      </span>
                      <Link href="/app/treasury/opening/new" className={styles.openingCreateLink} onClick={() => setOpen(false)}>
                        <FilePlus2 size={16} strokeWidth={2.2} aria-hidden="true" />
                        <span>บันทึกยอดยกมา</span>
                      </Link>
                    </div>
                  ) : null}
                  {children}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
