"use client";

import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { deactivateFinancialAccountAction, deactivatePurposeAction } from "./actions";
import styles from "./treasury.module.css";

type Props = { kind: "account" | "purpose"; id: string; name: string };

export function DeactivateButton({ kind, id, name }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const label = `${kind === "account" ? "บัญชี" : "วัตถุประสงค์"} ${name}`;

  async function deactivate(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const input = { id, reason: reason ?? "" };
      const result =
        kind === "account" ? await deactivateFinancialAccountAction(input) : await deactivatePurposeAction(input);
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
      <Button variant="secondary" icon={Ban} aria-label={`ปิดใช้งาน${label}`} onClick={() => setConfirming(true)}>
        ปิดใช้งาน
      </Button>
      {error ? (
        <div className={styles.notice}>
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
