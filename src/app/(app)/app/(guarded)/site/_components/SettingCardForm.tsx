"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FieldSpec } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { publishSettingAction, saveSettingAction } from "../actions";
import { FieldsForm } from "./FieldsForm";
import type { FormValues } from "./FieldsForm";
import styles from "../site.module.css";

/** ฟอร์มของการ์ดค่าตั้งหนึ่งใบ บันทึกเป็นฉบับร่างก่อน แล้วผู้เผยแพร่อีกคนกดเผยแพร่ */
export function SettingCardForm({
  settingKey,
  fields,
  initial,
  hasDraft,
  canManage,
  canPublish,
  isLastEditor,
}: {
  settingKey: string;
  fields: FieldSpec[];
  initial: FormValues;
  hasDraft: boolean;
  canManage: boolean;
  canPublish: boolean;
  isLastEditor: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function publish() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await publishSettingAction({ key: settingKey });
      if (result.ok) router.refresh();
      else setError(result.message);
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {hasDraft && canPublish && isLastEditor ? (
        <div className={styles.banner}>
          <Banner tone="warning">คุณเป็นผู้แก้ไขล่าสุดของการ์ดนี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนตรวจและเผยแพร่</Banner>
        </div>
      ) : null}
      {error ? (
        <div className={styles.banner}>
          <Banner tone="error">{error}</Banner>
        </div>
      ) : null}
      <FieldsForm
        idPrefix={`setting-${settingKey}`}
        fields={fields}
        initial={initial}
        disabled={!canManage}
        submitLabel="บันทึกฉบับร่าง"
        onSubmit={async (values) => {
          const result = await saveSettingAction({ key: settingKey, values });
          return result;
        }}
        extra={
          hasDraft && canPublish ? (
            <Button icon={Send} pending={pending} disabled={isLastEditor} onClick={publish}>
              เผยแพร่ฉบับร่างนี้
            </Button>
          ) : null
        }
      />
    </>
  );
}
