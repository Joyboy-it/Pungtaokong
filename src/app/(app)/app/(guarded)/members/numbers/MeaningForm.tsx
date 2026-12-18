"use client";

import { Eraser, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextAreaField } from "@/ui/TextAreaField";
import { TextField } from "@/ui/TextField";
import { clearMeaningAction, saveMeaningAction } from "../actions";
import { FormDialog } from "./FormDialog";
import styles from "./numbers.module.css";

const NETWORK = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
const DIGITS = /^[0-9]{1,8}$/;
const OPEN_MEANING = "member-meaning-edit";

export type MeaningDraft = { code: string; shortText: string; longText: string; custom: boolean };

/** เปิดหน้าต่างแก้ความหมายของเลขที่ระบุ จากปุ่มบนการ์ดหรือรายการที่เขียนเอง */
export function requestMeaningEdit(draft: MeaningDraft) {
  window.dispatchEvent(new CustomEvent<MeaningDraft>(OPEN_MEANING, { detail: draft }));
}

/** ปุ่มเล็กบนการ์ด เปิดหน้าต่างแก้ความหมายเลขนั้น */
export function EditMeaningButton({ code, shortText, longText, custom, className }: MeaningDraft & { className?: string }) {
  return (
    <button
      type="button"
      className={className ?? styles.savedButton}
      aria-label={`แก้คำเลข ${code}`}
      onClick={() => requestMeaningEdit({ code, shortText, longText, custom })}
    >
      {className ? (
        <>
          <PenLine size={11} aria-hidden="true" />
          <span>แก้</span>
        </>
      ) : (
        `${code} ${shortText}`
      )}
    </button>
  );
}

/** ปุ่มเปิดหน้าต่างแก้ความหมายเลข เฉพาะผู้ดูแลการเงิน */
export function MeaningForm({
  initialCode,
  initialShort,
  initialLong,
  custom: initialCustom,
}: {
  initialCode: string;
  initialShort: string;
  initialLong: string;
  custom: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initialCode !== "");
  const [code, setCode] = useState(initialCode);
  const [shortText, setShortText] = useState(initialShort);
  const [longText, setLongText] = useState(initialLong);
  const [custom, setCustom] = useState(initialCustom);
  const [errors, setErrors] = useState<{ code?: string; shortText?: string; longText?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    function onEdit(event: Event) {
      const draft = (event as CustomEvent<MeaningDraft>).detail;
      setCode(draft.code);
      setShortText(draft.shortText);
      setLongText(draft.longText);
      setCustom(draft.custom);
      setErrors({});
      setFailure(null);
      setDone(null);
      setOpen(true);
    }
    window.addEventListener(OPEN_MEANING, onEdit);
    return () => window.removeEventListener(OPEN_MEANING, onEdit);
  }, []);

  function close() {
    if (pending) return;
    setOpen(false);
  }

  function blank() {
    setCode("");
    setShortText("");
    setLongText("");
    setCustom(false);
    setErrors({});
    setFailure(null);
    setDone(null);
    setOpen(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    setDone(null);
    const next: typeof errors = {};
    if (!DIGITS.test(code.trim()) || /^0+$/.test(code.trim())) next.code = "กรอกเลขเป็นตัวเลข 1-8 หลัก";
    if (shortText.trim().length < 1 || shortText.trim().length > 80) next.shortText = "ข้อความสั้นต้องมีอย่างน้อย 1 ตัวอักษร และไม่เกิน 80";
    if (longText.trim().length < 1 || longText.trim().length > 1000) next.longText = "ข้อความยาวต้องมีอย่างน้อย 1 ตัวอักษร และไม่เกิน 1,000";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await saveMeaningAction({ code: code.trim(), shortText: shortText.trim(), longText: longText.trim() });
      if (!result.ok) return setFailure(result.message);
      setCustom(true);
      setDone("บันทึกความหมายของเลขนี้แล้ว");
      router.refresh();
    } catch {
      setFailure(NETWORK);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function clear() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure(null);
    setDone(null);
    try {
      const result = await clearMeaningAction({ code: code.trim() });
      if (!result.ok) return setFailure(result.message);
      setCustom(false);
      setDone("ลบคำที่เขียนเองแล้ว เลขนี้กลับไปใช้คำอัตโนมัติ");
      router.refresh();
    } catch {
      setFailure(NETWORK);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className={`${styles.launch} ${styles.launchQuiet}`} onClick={blank}>
        <PenLine size={16} aria-hidden="true" />
        แก้ความหมายเลข
      </button>
      <FormDialog open={open} title={code ? `แก้ความหมายเลข ${code}` : "แก้ความหมายเลข"} pending={pending} onClose={close}>
        <form onSubmit={submit} className={styles.popupBody} noValidate>
          {failure ? <Banner tone="error">{failure}</Banner> : null}
          {done ? <Banner tone="success">{done}</Banner> : null}
          <p className={styles.formNote}>คำที่บันทึกจะทับคำที่ระบบแต่งไว้ของเลขนี้ใบเดียว เลขที่ยังไม่แก้จะใช้คำอัตโนมัติเหมือนเดิม</p>
          <div className={styles.lockFields}>
            <TextField
              id="meaning-code"
              label="เลข"
              helper="เลข 0 นำหน้าจะถูกตัดออก"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCustom(false);
                setErrors((prev) => ({ ...prev, code: undefined }));
              }}
              inputMode="numeric"
              maxLength={8}
              autoComplete="off"
              error={errors.code}
            />
            <TextField
              id="meaning-short"
              label="ข้อความสั้น"
              helper="แสดงใต้ตัวเลข ไม่เกิน 80 ตัวอักษร"
              value={shortText}
              onChange={(e) => {
                setShortText(e.target.value);
                setErrors((prev) => ({ ...prev, shortText: undefined }));
              }}
              maxLength={80}
              autoComplete="off"
              error={errors.shortText}
            />
          </div>
          <TextAreaField
            id="meaning-long"
            label="ข้อความยาว"
            helper="แสดงเมื่อชี้เมาส์ ไม่เกิน 1,000 ตัวอักษร"
            value={longText}
            onChange={(e) => {
              setLongText(e.target.value);
              setErrors((prev) => ({ ...prev, longText: undefined }));
            }}
            maxLength={1000}
            rows={4}
            error={errors.longText}
          />
          <div className={styles.formActions}>
            <Button type="submit" icon={PenLine} pending={pending}>
              บันทึกความหมาย
            </Button>
            {custom ? (
              <Button type="button" variant="secondary" icon={Eraser} pending={pending} onClick={clear}>
                กลับไปใช้คำอัตโนมัติ
              </Button>
            ) : null}
          </div>
        </form>
      </FormDialog>
    </>
  );
}
