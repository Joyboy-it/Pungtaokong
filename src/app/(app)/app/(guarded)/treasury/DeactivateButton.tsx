"use client";

import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { deactivateFinancialAccountAction } from "./actions";
import styles from "./treasury-overview.module.css";

type Props = { id: string; name: string };

export function DeactivateButton({ id, name }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const label = `บัญชี ${name}`;

  async function deactivate(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await deactivateFinancialAccountAction({ id, reason: reason ?? "" });
      setConfirming(false);
      if (result.ok) {
        setError(null);
        router.refresh();
      } else {
        setError(result.message);
      }
    } catch {
      setConfirming(false);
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
        className={styles.deactivateBtn}
        aria-label={`ปิดใช้งาน${label}`}
        onClick={() => setConfirming(true)}
      >
        <Ban size={14} strokeWidth={2} aria-hidden="true" />
        <span>ปิดใช้งาน</span>
      </button>
      {error ? (
        <div className={styles.inlineError}>
          <Banner tone="error">{error}</Banner>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirming}
        title={`ปิดใช้งาน${label}`}
        confirmLabel="ยืนยันการปิดใช้งาน"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={deactivate}
      >
        <p>รายการนี้จะใช้กับรายการใหม่ไม่ได้อีก ประวัติเดิมยังอยู่ครบ ปิดใช้งานได้เมื่อไม่มียอดคงเหลือ</p>
      </ConfirmDialog>
    </>
  );
}
