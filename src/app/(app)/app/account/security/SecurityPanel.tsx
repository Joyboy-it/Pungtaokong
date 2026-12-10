"use client";

import { CheckCircle2, CircleDashed, Eye, EyeOff, Info, KeyRound, MessageCircle, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { PageHead } from "@/app/(app)/app/(guarded)/PageHead";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { prepareLineLinkAction } from "./actions";
import styles from "./SecurityPanel.module.css";

const MESSAGES = {
  wrongPassword: "รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  alreadyLinked: "บัญชีนี้ผูก LINE ไว้แล้ว",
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

export function SecurityPanel({ lineLinked }: { lineLinked: boolean }) {
  return (
    <>
      <PageHead
        backHref="/app"
        title="ความปลอดภัยของบัญชี"
        description="จัดการการผูกบัญชี LINE และเปลี่ยนรหัสผ่านของคุณ"
      />
      <div className={styles.grid}>
        <LineCard linked={lineLinked} />
        <PasswordCard />
      </div>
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
      <div className={styles.cardHead}>
        <span className={styles.iconTileKey} aria-hidden="true">
          <KeyRound size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>เปลี่ยนรหัสผ่าน</h2>
          <p className={styles.subtitle}>หลังเปลี่ยน ระบบจะออกจากระบบในเครื่องอื่นทั้งหมด</p>
        </div>
      </div>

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
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
        <div className={styles.actions}>
          <Button
            variant="secondary"
            icon={show ? EyeOff : Eye}
            onClick={() => setShow((shown) => !shown)}
            disabled={pending}
          >
            {show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
          </Button>
          <Button type="submit" icon={KeyRound} pending={pending}>
            เปลี่ยนรหัสผ่าน
          </Button>
        </div>
      </form>
    </Card>
  );
}

function LineCard({ linked }: { linked: boolean }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    setMessage(null);
    try {
      const result = await prepareLineLinkAction(password);
      if (!result.ok) {
        if (result.code === "WRONG_PASSWORD") setError(MESSAGES.wrongPassword);
        else if (result.code === "LINE_ALREADY_LINKED") setMessage(MESSAGES.alreadyLinked);
        else setMessage(MESSAGES.network);
        return;
      }
      const linkedResult = await authClient.linkSocial({ provider: "line", callbackURL: "/app/account/security" });
      if (linkedResult.error) setMessage(MESSAGES.network);
    } catch {
      setMessage(MESSAGES.network);
    } finally {
      busy.current = false;
      setPending(false);
      focusFirstInvalidSoon(formRef.current);
    }
  }

  return (
    <Card>
      <div className={styles.cardHead}>
        <span className={styles.iconTileLine} aria-hidden="true">
          <MessageCircle size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>LINE</h2>
          <p className={styles.subtitle}>เข้าสู่ระบบได้รวดเร็วโดยไม่ต้องพิมพ์รหัสผ่าน</p>
        </div>
        <span className={linked ? styles.status : styles.statusWait}>
          {linked ? (
            <CheckCircle2 size={18} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <CircleDashed size={18} strokeWidth={2.2} aria-hidden="true" />
          )}
          <span>{linked ? "ผูก LINE แล้ว" : "ยังไม่ได้ผูก LINE"}</span>
        </span>
      </div>

      {linked ? (
        <div className={styles.linked}>
          <div className={styles.linkedBox}>
            <ShieldCheck size={24} strokeWidth={2} className={styles.linkedIcon} aria-hidden="true" />
            <div className={styles.linkedCopy}>
              <p className={styles.linkedTitle}>พร้อมเข้าสู่ระบบด้วย LINE</p>
              <p className={styles.linkedDesc}>เข้าสู่ระบบด้วยปุ่ม LINE ได้ และยังใช้ชื่อผู้ใช้กับรหัสผ่านได้</p>
            </div>
          </div>
          <div className={styles.infoNote}>
            <Info size={20} strokeWidth={2} className={styles.infoIcon} aria-hidden="true" />
            <p>การเปลี่ยน LINE ให้ผู้ดูแลระบบทำให้ จากหน้าผู้ใช้ แล้วกลับมาผูกใหม่ที่หน้านี้</p>
          </div>
        </div>
      ) : (
        <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
          <div className={styles.infoNote}>
            <Info size={20} strokeWidth={2} className={styles.infoIcon} aria-hidden="true" />
            <p>กรอกรหัสผ่านปัจจุบัน แล้วไปยืนยันใน LINE ของคุณ</p>
          </div>

          <div className={styles.passwordField}>
            <label className={styles.passwordLabel} htmlFor="line-link-password">
              รหัสผ่านปัจจุบัน
            </label>
            <div className={styles.passwordBox} data-invalid={error ? "true" : undefined}>
              <input
                id="line-link-password"
                className={styles.passwordInput}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "line-link-password-error" : undefined}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                onClick={() => setShow((shown) => !shown)}
                disabled={pending}
              >
                {show ? <EyeOff size={18} strokeWidth={2} aria-hidden="true" /> : <Eye size={18} strokeWidth={2} aria-hidden="true" />}
                <span>{show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}</span>
              </button>
            </div>
            {error ? (
              <p id="line-link-password-error" className={styles.fieldError} role="alert">
                {error}
              </p>
            ) : null}
          </div>

          {message ? <Banner tone="error">{message}</Banner> : null}

          <div className={styles.actionsEnd}>
            <Button type="submit" icon={MessageCircle} pending={pending} className={styles.lineSubmit}>
              ผูก LINE
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
