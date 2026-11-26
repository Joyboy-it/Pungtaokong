"use client";

import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { deactivateCategoryAction } from "./actions";
import styles from "./categories.module.css";

export type CategoryRowData = {
  id: string;
  name: string;
  active: boolean;
  /** บัญชีที่ผูก เช่น "5020 ค่าสาธารณูปโภค" */
  accountLabel: string;
  isChild: boolean;
};

export function CategoryRow({ category }: { category: CategoryRowData }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function deactivate(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await deactivateCategoryAction({ id: category.id, reason: reason ?? "" });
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
    <li className={[styles.row, category.isChild ? styles.child : null].filter(Boolean).join(" ")}>
      <span className={styles.text}>
        <strong>{category.name}</strong>
        <span className={styles.account}>{category.accountLabel}</span>
      </span>
      {category.active ? (
        <Button variant="secondary" icon={Ban} aria-label={`ปิดใช้งานหมวด ${category.name}`} onClick={() => setConfirming(true)}>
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
        title={`ปิดใช้งานหมวดหมู่ ${category.name}`}
        confirmLabel="ยืนยันการปิดใช้งาน"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={deactivate}
      >
        <p>หมวดนี้จะเลือกใช้กับรายการใหม่ไม่ได้อีก รายการเดิมยังอยู่ครบ หมวดย่อยของหมวดนี้ (ถ้ามี) ต้องปิดแยกต่างหาก</p>
      </ConfirmDialog>
    </li>
  );
}
