"use client";

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import styles from "./rail.module.css";

type Props = {
  /** ชื่อของแถว เช่น "โครงการเด่น" ชื่อพื้นที่เลื่อนสำหรับโปรแกรมอ่านหน้าจอคือ "รายการ" ตามด้วยชื่อนี้ (ไม่ซ้ำกับหัวข้อส่วนที่เป็น region อยู่แล้ว) */
  label: string;
  /** แนวนอน (ค่าเริ่มต้น) หรือแนวตั้งสำหรับบอร์ดประกาศ */
  orientation?: "horizontal" | "vertical";
  /** รายการแต่ละชิ้นเป็น <li> */
  children: ReactNode;
};

const END_TOLERANCE = 2;

/**
 * แถวเลื่อนที่ผู้ใช้ควบคุมเอง: ปุ่มมีป้ายชื่อ "ก่อนหน้า/ถัดไป" (บอร์ดใช้ "เลื่อนขึ้น/เลื่อนลง") ปุ่มจะกดไม่ได้เมื่อสุดทาง
 * พื้นที่เลื่อนโฟกัสด้วยคีย์บอร์ดได้และเลื่อนด้วยลูกศร ไม่เลื่อนอัตโนมัติ ไม่วนซ้ำ (ดู pages/public-site.md)
 */
export function Rail({ label, orientation = "horizontal", children }: Props) {
  const vertical = orientation === "vertical";
  const scroller = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const position = vertical ? el.scrollTop : el.scrollLeft;
    const size = vertical ? el.clientHeight : el.clientWidth;
    const total = vertical ? el.scrollHeight : el.scrollWidth;
    setAtStart(position <= END_TOLERANCE);
    setAtEnd(position + size >= total - END_TOLERANCE);
  }, [vertical]);

  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [measure]);

  function move(direction: 1 | -1) {
    const el = scroller.current;
    if (!el) return;
    const step = (vertical ? el.clientHeight : el.clientWidth) * 0.9 * direction;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ [vertical ? "top" : "left"]: step, behavior: reduce ? "auto" : "smooth" });
  }

  const backLabel = vertical ? "เลื่อนขึ้น" : "ก่อนหน้า";
  const forwardLabel = vertical ? "เลื่อนลง" : "ถัดไป";
  const BackIcon = vertical ? ChevronUp : ChevronLeft;
  const ForwardIcon = vertical ? ChevronDown : ChevronRight;

  return (
    <div className={styles.rail} data-orientation={orientation}>
      <div
        ref={scroller}
        className={styles.track}
        tabIndex={0}
        role="region"
        aria-label={`รายการ${label}`}
        onScroll={measure}
      >
        <ul className={styles.list}>{children}</ul>
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.button} onClick={() => move(-1)} disabled={atStart}>
          <BackIcon size={24} strokeWidth={2} aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        <button type="button" className={styles.button} onClick={() => move(1)} disabled={atEnd}>
          <span>{forwardLabel}</span>
          <ForwardIcon size={24} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
