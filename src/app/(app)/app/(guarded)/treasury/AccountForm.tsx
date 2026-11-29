"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { RadioCards } from "@/ui/RadioCards";
import { TextField } from "@/ui/TextField";
import { createFinancialAccountAction } from "./actions";
import { ACCOUNT_TYPES } from "./labels";
import styles from "./treasury.module.css";

type Notice = { tone: "success" | "error"; text: string };
type Errors = { name?: string; bankName?: string };

export function AccountForm() {
  const router = useRouter();
  const [type, setType] = useState<"cash" | "bank">("cash");
  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const closeTimer = useRef<number | null>(null);
  const titleId = useId();

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const trimmedName = name.trim();
    const trimmedBank = bankName.trim();
    const next: Errors = {};
    if (trimmedName.length === 0) next.name = "กรุณากรอกชื่อบัญชี";
    if (type === "bank" && trimmedBank.length === 0) next.bankName = "กรุณากรอกชื่อธนาคาร";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const number = accountNumber.trim();
      const result = await createFinancialAccountAction(
        type === "bank"
          ? { name: trimmedName, type, bankName: trimmedBank, ...(number ? { accountNumber: number } : {}) }
          : { name: trimmedName, type },
      );
      if (result.ok) {
        setNotice({ tone: "success", text: `เพิ่มบัญชี ${trimmedName} แล้ว` });
        setName("");
        setBankName("");
        setAccountNumber("");
        setType("cash");
        router.refresh();
        closeTimer.current = window.setTimeout(() => setOpen(false), 900);
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <Button type="button" icon={Plus} onClick={() => setOpen(true)}>
        เพิ่มบัญชีเงิน
      </Button>
      {open ? (
    <div className={styles.backdrop} onClick={() => setOpen(false)}>
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} onClick={(event) => event.stopPropagation()}>
      <form ref={formRef} onSubmit={submit} className={styles.dialogForm} noValidate>
        <h2 id={titleId}>เพิ่มบัญชีเงิน</h2>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <RadioCards name="accountType" legend="ประเภทบัญชี" value={type} options={[...ACCOUNT_TYPES]} onChange={setType} />
        <TextField
          label="ชื่อบัญชี"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((current) => ({ ...current, name: undefined }));
          }}
          autoComplete="off"
          error={errors.name}
        />
        {type === "bank" ? (
          <>
            <TextField
              label="ชื่อธนาคาร"
              value={bankName}
              onChange={(e) => {
                setBankName(e.target.value);
                setErrors((current) => ({ ...current, bankName: undefined }));
              }}
              autoComplete="off"
              error={errors.bankName}
            />
            <TextField
              label="เลขที่บัญชี"
              helper="ไม่บังคับ ผู้ที่ไม่ใช่ผู้ดูแลการเงินจะเห็นเฉพาะ 4 ตัวท้าย"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
            />
          </>
        ) : null}
        <div className={styles.actions}>
          <Button type="submit" icon={Plus} pending={pending}>
            บันทึกบัญชีเงิน
          </Button>
          <Button type="button" variant="secondary" icon={X} onClick={() => setOpen(false)}>
            ปิด
          </Button>
        </div>
      </form>
    </div>
    </div>
      ) : null}
    </>
  );
}
