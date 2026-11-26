"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { createPurposeAction } from "./actions";
import styles from "./treasury.module.css";

type Notice = { tone: "success" | "error"; text: string };

export function PurposeForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setNameError("กรุณากรอกชื่อวัตถุประสงค์");
      focusFirstInvalidSoon(formRef.current);
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      const detail = description.trim();
      const result = await createPurposeAction({ name: trimmedName, ...(detail ? { description: detail } : {}) });
      if (result.ok) {
        setNotice({ tone: "success", text: `เพิ่มวัตถุประสงค์ ${trimmedName} แล้ว` });
        setName("");
        setDescription("");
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
      <h2>เพิ่มวัตถุประสงค์ของเงิน</h2>
      <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <TextField
          label="ชื่อวัตถุประสงค์"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          autoComplete="off"
          error={nameError}
        />
        <TextField
          label="คำอธิบาย (ไม่บังคับ)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          autoComplete="off"
        />
        <Button type="submit" icon={Plus} pending={pending}>
          เพิ่มวัตถุประสงค์
        </Button>
      </form>
    </Card>
  );
}
