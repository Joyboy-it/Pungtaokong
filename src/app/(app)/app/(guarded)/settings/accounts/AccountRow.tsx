"use client";

import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { AccountSummary } from "@/modules/ledger";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { deactivateAccountAction } from "./actions";
import styles from "./accounts.module.css";

export function AccountRow({ account }: { account: AccountSummary }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const label = `${account.code} ${account.name}`;

  async function deactivate(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await deactivateAccountAction({ key: account.key, reason: reason ?? "" });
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
    <li className={styles.row}>
      <span className={styles.name}>{label}</span>
      {account.active ? (
        <Button variant="secondary" icon={Ban} aria-label={`ปิดใช้งานบัญชี ${label}`} onClick={() => setConfirming(true)}>
          ปิดใช้งาน
        </Button>
      ) : (
        <span className={styles.badge}>ปิดใช้งาน</span>
      )}
      {error ? (
        <div className={styles.notice}>
          <Banner tone="error">{error}</Banner>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirming}
        title={`ปิดใช้งานบัญชี ${label}`}
        confirmLabel="ยืนยันการปิดใช้งาน"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={deactivate}
      >
        <p>บัญชีนี้จะใช้ลงรายการใหม่ไม่ได้อีก ประวัติรายการเดิมยังอยู่ครบ และเปิดใช้งานกลับไม่ได้จากหน้านี้</p>
      </ConfirmDialog>
    </li>
  );
}
