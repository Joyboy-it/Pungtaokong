"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import styles from "../auction/auction.module.css";
import { createCodeAction } from "./actions";

/** เพิ่มรหัสสำรองไว้ก่อนขาย (เลขข้ามได้ เลขที่ยังไม่ขายจะว่างรอจำหน่าย) */
export function CodeAddForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFailure(null);
    const text = code.trim();
    if (!/^[0-9]{1,8}$/.test(text)) {
      setError("รหัสต้องเป็นตัวเลข 0-9 ความยาว 1-8 หลัก");
      return;
    }
    setError(undefined);
    busy.current = true;
    setPending(true);
    try {
      const result = await createCodeAction({ code: text });
      if (!result.ok) return setFailure(result.message);
      setCode("");
      router.refresh();
    } catch {
      setFailure("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      {failure ? <Banner tone="error">{failure}</Banner> : null}
      <TextField
        id="code-add"
        label="เพิ่มรหัสสมาชิกรอจำหน่าย"
        helper="ตัวเลข 1-8 หลัก เช่น 8888 หรือ 0099 (เลข 0 นำหน้าถือเป็นคนละรหัสกับ 99)"
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setError(undefined);
        }}
        inputMode="numeric"
        maxLength={8}
        autoComplete="off"
        error={error}
      />
      <Button type="submit" icon={Plus} pending={pending}>
        เพิ่มรหัส
      </Button>
    </form>
  );
}
