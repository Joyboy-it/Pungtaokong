"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { removePartyAction } from "./actions";
import styles from "./parties.module.css";

type Props = {
  id: string;
  name: string;
  code: string;
};

/** ปุ่มลบสำหรับบุคคลภายนอกที่ยังไม่เคยมีรายการประมูลหรือบริจาค */
export function PartyRowDelete({ id, name, code }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await removePartyAction({ id });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.actionDelete}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        title="ลบรายการที่ยังไม่ถูกใช้งาน"
      >
        <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
        <span>ลบ</span>
      </button>
      <ConfirmDialog
        open={open}
        title={`ลบบุคคลภายนอก ${name} (${code})`}
        confirmLabel="ยืนยันลบ"
        cancelLabel="ยกเลิก"
        pending={pending}
        onCancel={() => {
          if (!pending) setOpen(false);
        }}
        onConfirm={confirm}
      >
        <p>ลบได้เฉพาะบุคคลภายนอกที่ยังไม่เคยมีรายการประมูลหรือบริจาค การลบนี้ไม่สามารถย้อนกลับได้</p>
        {error ? (
          <div className={styles.deleteError}>
            <Banner tone="error">{error}</Banner>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
