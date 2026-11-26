"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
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
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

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
        router.refresh();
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
    <Card>
      <h2>เพิ่มบัญชีเงิน</h2>
      <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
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
        <Button type="submit" icon={Plus} pending={pending}>
          เพิ่มบัญชีเงิน
        </Button>
      </form>
    </Card>
  );
}
