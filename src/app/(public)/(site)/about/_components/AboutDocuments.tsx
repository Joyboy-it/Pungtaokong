"use client";

import { X, ZoomIn } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { AboutDocumentItem } from "@/modules/site-content/about";
import styles from "../about.module.css";

/** รายการเอกสารใบอนุญาตและการจดทะเบียน พร้อมกล่องขยายดูภาพเต็มจอ */
export function AboutDocuments({
  documents,
  mediaBase,
}: {
  documents: AboutDocumentItem[];
  mediaBase: string;
}) {
  const [active, setActive] = useState<AboutDocumentItem | null>(null);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!active) return;
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setActive(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      lastTrigger.current?.focus();
    };
  }, [active]);

  if (documents.length === 0) return null;

  return (
    <>
      <div className={styles.docGrid}>
        {documents.map((doc, index) => (
          <figure key={`${doc.mediaId}-${index}`} className={styles.docCard}>
            <div className={styles.docStage}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ภาพจากเส้นทาง /media หรือ /app/site/media ที่ตรวจสิทธิ์เอง */}
              <img src={`${mediaBase}/${doc.mediaId}`} alt={doc.title} className={styles.docImage} />
            </div>
            <figcaption className={styles.docFooter}>
              <span className={styles.docCaption}>{doc.title}</span>
              <button
                type="button"
                className={styles.zoomButton}
                aria-label={`ขยายภาพ ${doc.title}`}
                onClick={(event) => {
                  lastTrigger.current = event.currentTarget;
                  setActive(doc);
                }}
              >
                <ZoomIn size={18} strokeWidth={2} aria-hidden="true" />
                <span>ขยายภาพ</span>
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      {active ? (
        <div
          className={styles.lightboxBackdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) setActive(null);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.lightboxDialog}>
            <div className={styles.lightboxHead}>
              <h3 id={titleId} className={styles.lightboxTitle}>
                {active.title}
              </h3>
              <button ref={closeRef} type="button" className={styles.lightboxClose} onClick={() => setActive(null)}>
                <X size={18} strokeWidth={2} aria-hidden="true" />
                <span>ปิด</span>
              </button>
            </div>
            <div className={styles.lightboxBody}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ภาพขยายเต็มจากเส้นทางสื่อที่ตรวจสิทธิ์เอง */}
              <img src={`${mediaBase}/${active.mediaId}`} alt={active.title} className={styles.lightboxImage} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
