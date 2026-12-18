"use client";

import { LockOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { setCodeLockedAction } from "../actions";
import styles from "./numbers.module.css";

/** ปลดล็อกเลขที่ล็อกไว้ประมูล ต้องยืนยันในกล่องก่อน จึงจะปลดจริง เฉพาะผู้ดูแลการเงิน */
export function UnlockButton({ id, code }: { id: string; code: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function unlock() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    try {
      const result = await setCodeLockedAction({ id, locked: false });
      if (!result.ok) return setFailure(result.message);
      setOpen(false);
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.unlock}
        aria-label={`ปลดล็อกเลข ${code}`}
        onClick={(event) => {
          event.stopPropagation();
          setFailure(null);
          setOpen(true);
        }}
      >
        <LockOpen size={11} aria-hidden="true" />
        <span>ปลดล็อก</span>
      </button>
      {open
        ? createPortal(
            <ConfirmDialog
              open={open}
              title={`ปลดล็อกเลข ${code}`}
              confirmLabel="ยืนยันปลดล็อก"
              cancelLabel="ยังไม่ปลด"
              pending={pending}
              onCancel={() => {
                if (!pending) setOpen(false);
              }}
              onConfirm={unlock}
            >
              <p>เลขนี้จะว่างและขายได้ทันที หากกดผิดให้กดยังไม่ปลด</p>
              {failure ? <p role="alert">{failure}</p> : null}
            </ConfirmDialog>,
            document.body,
          )
        : null}
    </>
  );
}
