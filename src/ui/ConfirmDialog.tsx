"use client";

import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Button } from "./Button";
import { TextField } from "./TextField";
import styles from "./ConfirmDialog.module.css";

type Props = {
  open: boolean;
  /** ประโยคแรกบอกการกระทำเต็ม เช่น "บันทึกบทบาทของสมชายเป็นผู้ตรวจสอบ" */
  title: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** บังคับกรอกเหตุผลก่อนกดยืนยันได้ */
  requireReason?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
  pending?: boolean;
  children?: ReactNode;
};

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), [href], select:not(:disabled), textarea:not(:disabled)";

/**
 * กล่องยืนยันการทำรายการสำคัญ ไม่ปิดเมื่อแตะนอกกล่อง (กันแตะพลาด) โฟกัสวนอยู่ในกล่อง
 */
export function ConfirmDialog(props: Props) {
  return props.open ? <DialogBody {...props} /> : null;
}

function DialogBody({
  title,
  confirmLabel,
  cancelLabel = "กลับไปแก้ไข",
  requireReason = false,
  onConfirm,
  onCancel,
  pending = false,
  children,
}: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => previous?.focus();
  }, []);

  const reasonMissing = requireReason && reason.trim().length === 0;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !pending) {
      onCancel();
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
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.dialog}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
        {requireReason ? (
          <TextField
            label="เหตุผล"
            helper="บันทึกไว้ในประวัติการเปลี่ยนแปลง"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        ) : null}
        <div className={styles.actions}>
          <Button variant="secondary" icon={ArrowLeft} className={styles.action} onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            icon={Check}
            className={styles.action}
            onClick={() => onConfirm(requireReason ? reason.trim() : undefined)}
            disabled={reasonMissing}
            pending={pending}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

