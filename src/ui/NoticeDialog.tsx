"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Button } from "./Button";
import styles from "./ConfirmDialog.module.css";

type Props = {
  /** ประโยคแรกบอกเรื่องที่แจ้ง เช่น "ยังกรอกไม่ครบ" */
  title: string;
  closeLabel?: string;
  onClose: () => void;
  children?: ReactNode;
};

const FOCUSABLE = "button:not(:disabled), [href]";

/**
 * กล่องแจ้งเตือนที่มีปุ่มปิดปุ่มเดียว ไม่ปิดเมื่อแตะนอกกล่อง โฟกัสวนอยู่ในกล่อง
 * ปิดด้วย Escape ได้ เมื่อปิดโฟกัสกลับไปที่ปุ่มที่เปิดกล่อง
 */
export function NoticeDialog({ title, closeLabel = "กลับไปแก้ไข", onClose, children }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => previous?.focus();
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    // การแตะที่พื้นหลังไม่ทำอะไรโดยตั้งใจ
    <div className={styles.backdrop}>
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} onKeyDown={onKeyDown}>
        <h2 id={titleId}>{title}</h2>
        {children}
        <div className={styles.actions}>
          <Button icon={ArrowLeft} className={styles.action} onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
