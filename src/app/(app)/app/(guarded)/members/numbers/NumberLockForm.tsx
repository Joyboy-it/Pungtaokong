"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import { lockNumbersAction } from "../actions";
import { FormDialog } from "./FormDialog";
import styles from "./numbers.module.css";

const NETWORK = "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
const DIGITS = /^[0-9]{1,8}$/;

/** ปุ่มเปิดหน้าต่างแจ้งเลขที่ใช้ในการประมูล เฉพาะผู้ดูแลการเงิน */
export function NumberLockForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  function close() {
    if (pending) return;
    setOpen(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    setDone(null);
    const next: typeof errors = {};
    if (!DIGITS.test(from.trim()) || Number(from) < 1) next.from = "กรอกเลขเริ่มต้นเป็นตัวเลขตั้งแต่ 1 ขึ้นไป";
    if (to.trim() !== "" && (!DIGITS.test(to.trim()) || Number(to) < Number(from))) next.to = "เลขสุดท้ายต้องเป็นตัวเลขและไม่น้อยกว่าเลขเริ่มต้น";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await lockNumbersAction({
        from: Number(from),
        ...(to.trim() ? { to: Number(to) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      if (!result.ok) return setFailure(result.message);
      setDone(`ล็อกไว้ประมูลแล้ว ${result.locked} เลข${result.skipped > 0 ? ` (ข้าม ${result.skipped} เลขที่ขายแล้วหรือล็อกอยู่แล้ว)` : ""}`);
      setFrom("");
      setTo("");
      setNote("");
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
      <button type="button" className={styles.launch} onClick={() => setOpen(true)}>
        <Lock size={16} aria-hidden="true" />
        แจ้งเลขที่ใช้ในการประมูล
      </button>
      <FormDialog open={open} title="แจ้งเลขที่ใช้ในการประมูล" pending={pending} onClose={close}>
        <form onSubmit={submit} className={styles.popupBody} noValidate>
          {failure ? <Banner tone="error">{failure}</Banner> : null}
          {done ? <Banner tone="success">{done}</Banner> : null}
          <div className={styles.lockFields}>
            <TextField
              id="lock-from"
              label="เลขเริ่มต้น"
              helper="ใส่เลขเดียวก็ได้"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setErrors((prev) => ({ ...prev, from: undefined }));
              }}
              inputMode="numeric"
              maxLength={8}
              autoComplete="off"
              error={errors.from}
            />
            <TextField
              id="lock-to"
              label="ถึงเลข"
              helper="ไม่บังคับ ล็อกได้ครั้งละไม่เกิน 500 เลข"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setErrors((prev) => ({ ...prev, to: undefined }));
              }}
              inputMode="numeric"
              maxLength={8}
              autoComplete="off"
              error={errors.to}
            />
            <TextField
              id="lock-note"
              label="หมายเหตุ"
              helper="ไม่บังคับ เช่น ประมูลงานบุญปีใหม่"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              autoComplete="off"
            />
          </div>
          <Button type="submit" icon={Lock} pending={pending}>
            ล็อกไว้ประมูล
          </Button>
        </form>
      </FormDialog>
    </>
  );
}
