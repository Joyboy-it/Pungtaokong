"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ContentStatus, FieldSpec } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { discardItemDraftAction, saveItemAction } from "../actions";
import { FieldsForm } from "./FieldsForm";
import type { FormValues } from "./FieldsForm";
import styles from "../site.module.css";

const LIVE_NOTE =
  "รายการนี้แสดงอยู่บนเว็บ แก้ไขแล้วบันทึกเป็นฉบับแก้ไข เว็บยังแสดงฉบับเดิมจนกว่าผู้เผยแพร่อีกคนจะเผยแพร่ฉบับแก้ไข";
const PENDING_NOTE = "รายการนี้มีฉบับแก้ไขที่รอเผยแพร่ ฟอร์มด้านล่างแสดงฉบับแก้ไข เว็บยังแสดงฉบับเดิม";
const SAVED_EDIT = "บันทึกฉบับแก้ไขแล้ว เว็บยังแสดงฉบับเดิมจนกว่าผู้เผยแพร่อีกคนจะเผยแพร่ฉบับแก้ไข";

/** ฟอร์มสร้างหรือแก้เนื้อหา (ส่ง id เมื่อแก้) รายการที่แสดงอยู่บันทึกเป็นฉบับแก้ไข รายการอื่นบันทึกเป็นฉบับร่าง */
export function ItemEditor({
  kind,
  id,
  fields,
  initial,
  disabled,
  status = "draft",
  hasDraft = false,
}: {
  kind: string;
  id?: string;
  fields: FieldSpec[];
  initial: FormValues;
  disabled: boolean;
  status?: ContentStatus;
  /** มีฉบับแก้ไขรอเผยแพร่ (เฉพาะรายการที่แสดงอยู่) */
  hasDraft?: boolean;
}) {
  const router = useRouter();
  const createdId = useRef<string | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const live = status === "published";

  async function discard() {
    if (busy.current || !id) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await discardItemDraftAction({ kind, id });
      setConfirming(false);
      if (result.ok) router.refresh();
      else setError(result.message);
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
      {live ? (
        <div className={styles.banner}>
          <Banner tone="warning">{hasDraft ? PENDING_NOTE : LIVE_NOTE}</Banner>
        </div>
      ) : null}
      {error ? (
        <div className={styles.banner}>
          <Banner tone="error">{error}</Banner>
        </div>
      ) : null}
      <FieldsForm
        // เมื่อค่าในฟอร์มเปลี่ยนจากฝั่งเซิร์ฟเวอร์ (เช่นทิ้งฉบับแก้ไข) ให้สร้างฟอร์มใหม่ด้วยค่าที่ถูกต้อง
        key={JSON.stringify(initial)}
        idPrefix={`item-${kind}`}
        fields={fields}
        initial={initial}
        disabled={disabled}
        submitLabel={live ? "บันทึกฉบับแก้ไข" : "บันทึกฉบับร่าง"}
        savedMessage={live ? SAVED_EDIT : undefined}
        onSubmit={async (values) => {
          const result = await saveItemAction({ kind, id, values });
          if (result.ok) createdId.current = result.id;
          return result.ok ? { ok: true } : result;
        }}
        onSaved={() => {
          if (!id && createdId.current) router.replace(`/app/site/${kind}/${createdId.current}`);
        }}
        extra={
          live && hasDraft && !disabled ? (
            <Button variant="secondary" icon={Undo2} disabled={pending} onClick={() => setConfirming(true)}>
              ทิ้งฉบับแก้ไข
            </Button>
          ) : null
        }
      />
      <ConfirmDialog
        open={confirming}
        title="ทิ้งฉบับแก้ไขของรายการนี้"
        confirmLabel="ยืนยันการทิ้งฉบับแก้ไข"
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void discard()}
      >
        <p>เว็บยังแสดงฉบับเดิมต่อไป สิ่งที่แก้ไว้ในฉบับแก้ไขจะหายจากฟอร์มนี้ (ประวัติยังอยู่ในบันทึกการเปลี่ยนแปลง)</p>
      </ConfirmDialog>
    </>
  );
}
