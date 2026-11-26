"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AccountType } from "@/modules/ledger";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { SelectField } from "@/ui/SelectField";
import { TextField } from "@/ui/TextField";
import { createAccountAction } from "./actions";
import { ACCOUNT_CODE_PATTERN, ACCOUNT_TYPES } from "./labels";
import styles from "./accounts.module.css";

type Notice = { tone: "success" | "error"; text: string };

export function AccountForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("asset");
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const next: typeof errors = {};
    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    if (!ACCOUNT_CODE_PATTERN.test(trimmedCode)) {
      next.code = "รหัสบัญชีใช้ได้เฉพาะตัวเลข ตัวอักษรอังกฤษ จุด และขีด ยาวไม่เกิน 20 ตัว เช่น 1010";
    }
    if (trimmedName.length === 0) next.name = "กรุณากรอกชื่อบัญชี";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const result = await createAccountAction({ code: trimmedCode, name: trimmedName, type });
      if (result.ok) {
        setNotice({ tone: "success", text: `เพิ่มบัญชี ${trimmedCode} ${trimmedName} แล้ว` });
        setCode("");
        setName("");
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
      <h2>เพิ่มบัญชี</h2>
      <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <TextField
          label="รหัสบัญชี"
          helper="ตัวเลขหรือตัวอักษรอังกฤษ ห้ามซ้ำกับบัญชีอื่น เช่น 1010"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setErrors((current) => ({ ...current, code: undefined }));
          }}
          autoComplete="off"
          error={errors.code}
        />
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
        <SelectField
          label="ประเภทบัญชี"
          options={ACCOUNT_TYPES}
          value={type}
          onChange={(e) => setType(e.target.value as AccountType)}
        />
        <Button type="submit" icon={Plus} pending={pending}>
          เพิ่มบัญชี
        </Button>
      </form>
    </Card>
  );
}
