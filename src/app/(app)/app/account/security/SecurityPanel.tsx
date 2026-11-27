"use client";

import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import styles from "./SecurityPanel.module.css";

const MESSAGES = {
  wrongPassword: "รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  tooShort: `รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
  network: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
  tooMany: "ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง",
} as const;

type ErrorLike = { status?: number } | null | undefined;

/** ข้อความผิดพลาดทั่วไป ไม่แสดงข้อความดิบของระบบ */
function failureMessage(error: ErrorLike, whenRejected: string): string {
  if (error?.status === 429) return MESSAGES.tooMany;
  if (error?.status === undefined || error.status === 0 || error.status >= 500) return MESSAGES.network;
  return whenRejected;
}

export function SecurityPanel() {
  return (
    <>
      <h1>ความปลอดภัยของบัญชี</h1>
      <PasswordCard />
    </>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [currentError, setCurrentError] = useState<string | undefined>();
  const [nextError, setNextError] = useState<string | undefined>();
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setCurrentError(undefined);
    setNextError(undefined);
    setMessage(null);
    if (next.length < MIN_PASSWORD_LENGTH) {
      setNextError(MESSAGES.tooShort);
      focusFirstInvalidSoon(formRef.current);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      });
      if (result.error) {
        const text = failureMessage(result.error, MESSAGES.wrongPassword);
        if (text === MESSAGES.wrongPassword) setCurrentError(text);
        else setMessage({ tone: "error", text });
        return;
      }
      setCurrent("");
      setNext("");
      setMessage({
        tone: "success",
        text: "เปลี่ยนรหัสผ่านแล้ว และออกจากระบบในเครื่องอื่นทั้งหมดแล้ว",
      });
    } catch {
      setMessage({ tone: "error", text: MESSAGES.network });
    } finally {
      busy.current = false;
      setPending(false);
      focusFirstInvalidSoon(formRef.current);
    }
  }

  return (
    <Card>
      <h2>เปลี่ยนรหัสผ่าน</h2>
      <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
        <TextField
          label="รหัสผ่านปัจจุบัน"
          type={show ? "text" : "password"}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
          error={currentError}
        />
        <TextField
          label="รหัสผ่านใหม่"
          helper={`อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`}
          type={show ? "text" : "password"}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          error={nextError}
        />
        <Button variant="secondary" icon={show ? EyeOff : Eye} onClick={() => setShow((shown) => !shown)}>
          {show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        </Button>
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
        <Button type="submit" icon={KeyRound} pending={pending}>
          เปลี่ยนรหัสผ่าน
        </Button>
      </form>
    </Card>
  );
}
