"use client";

import { Copy, Eye, EyeOff, Fingerprint, KeyRound, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { formatThaiDate } from "@/lib/time";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import styles from "./SecurityPanel.module.css";

const MESSAGES = {
  wrongPassword: "รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  wrongCode: "รหัส 6 หลักไม่ถูกต้องหรือหมดอายุ กรุณาดูรหัสใหม่จากแอปยืนยันตัวตนแล้วกรอกอีกครั้ง",
  tooShort: `รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
  network: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
  tooMany: "ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง",
  passkeyFailed: "เพิ่มลายนิ้วมือหรือใบหน้าไม่สำเร็จ กรุณาลองอีกครั้ง",
  copyFailed: "คัดลอกไม่ได้ กรุณาจดรหัสสำรองด้วยตนเอง",
} as const;

type ErrorLike = { status?: number } | null | undefined;

/** ข้อความผิดพลาดทั่วไป ไม่แสดงข้อความดิบของระบบ */
function failureMessage(error: ErrorLike, whenRejected: string): string {
  if (error?.status === 429) return MESSAGES.tooMany;
  if (error?.status === undefined || error.status === 0 || error.status >= 500) return MESSAGES.network;
  return whenRejected;
}

type Props = { twoFactorEnabled: boolean; reason?: string };

export function SecurityPanel({ twoFactorEnabled, reason }: Props) {
  const [enabled, setEnabled] = useState(twoFactorEnabled);
  return (
    <>
      <h1>ความปลอดภัยของบัญชี</h1>
      {reason === "2fa" && !enabled ? (
        <Banner tone="warning">
          บทบาทของคุณต้องเปิดการยืนยันตัวตนสองชั้นก่อนจึงจะใช้งานส่วนอื่นของระบบได้ กรุณาตั้งค่าด้านล่าง
        </Banner>
      ) : null}
      <TotpCard enabled={enabled} onEnabled={() => setEnabled(true)} />
      <PasskeyCard />
      <PasswordCard />
    </>
  );
}

type TotpStep = "status" | "password" | "scan" | "backup";

function secretFrom(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function TotpCard({ enabled, onEnabled }: { enabled: boolean; onEnabled: () => void }) {
  const [step, setStep] = useState<TotpStep>("status");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [uri, setUri] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copyMessage, setCopyMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function guarded(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await action();
    } finally {
      busy.current = false;
      setPending(false);
      focusFirstInvalidSoon(formRef.current);
    }
  }

  function startEnable(event: FormEvent) {
    event.preventDefault();
    return guarded(async () => {
      setPasswordError(undefined);
      try {
        const result = await authClient.twoFactor.enable({ password });
        if (result.error || !result.data) {
          setPasswordError(failureMessage(result.error, MESSAGES.wrongPassword));
          return;
        }
        if (!("totpURI" in result.data)) {
          setPasswordError(MESSAGES.network);
          return;
        }
        setUri(result.data.totpURI);
        setBackupCodes(result.data.backupCodes);
        setPassword("");
        setStep("scan");
      } catch {
        setPasswordError(MESSAGES.network);
      }
    });
  }

  function verify(event: FormEvent) {
    event.preventDefault();
    return guarded(async () => {
      setCodeError(undefined);
      try {
        const result = await authClient.twoFactor.verifyTotp({ code: code.trim() });
        if (result.error) {
          setCodeError(failureMessage(result.error, MESSAGES.wrongCode));
          return;
        }
        onEnabled();
        setStep("backup");
      } catch {
        setCodeError(MESSAGES.network);
      }
    });
  }

  async function copyBackupCodes() {
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setCopyMessage({ tone: "success", text: "คัดลอกรหัสสำรองแล้ว กรุณาเก็บไว้ในที่ปลอดภัย" });
    } catch {
      setCopyMessage({ tone: "error", text: MESSAGES.copyFailed });
    }
  }

  function finish() {
    setBackupCodes([]);
    setUri("");
    setCode("");
    setCopyMessage(null);
    setStep("status");
  }

  return (
    <Card>
      <h2>การยืนยันตัวตนสองชั้น</h2>

      {step === "status" ? (
        <>
          <p className={styles.status}>
            {enabled ? <ShieldCheck size={28} aria-hidden="true" /> : <ShieldOff size={28} aria-hidden="true" />}
            <span>{enabled ? "เปิดใช้งานแล้ว" : "ยังไม่ได้เปิดใช้งาน"}</span>
          </p>
          <p>ใช้รหัส 6 หลักจากแอปยืนยันตัวตนบนโทรศัพท์ เพิ่มความปลอดภัยเมื่อเข้าสู่ระบบด้วยรหัสผ่าน</p>
          {!enabled ? (
            <Button icon={Smartphone} onClick={() => setStep("password")}>
              เปิดการยืนยันตัวตนสองชั้น
            </Button>
          ) : null}
        </>
      ) : null}

      {step === "password" ? (
        <form ref={formRef} onSubmit={startEnable} className={styles.form} noValidate>
          <p>เพื่อความปลอดภัย กรุณากรอกรหัสผ่านปัจจุบันก่อนเริ่มตั้งค่า</p>
          <TextField
            label="รหัสผ่านปัจจุบัน"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            error={passwordError}
          />
          <Button type="submit" icon={KeyRound} pending={pending}>
            ดำเนินการต่อ
          </Button>
        </form>
      ) : null}

      {step === "scan" ? (
        <form ref={formRef} onSubmit={verify} className={styles.form} noValidate>
          <p>
            เปิดแอปยืนยันตัวตน เช่น Google Authenticator หรือ Microsoft Authenticator แล้วสแกนภาพนี้
            หรือคัดลอกรหัสลับด้านล่างไปใส่ในแอปเอง
          </p>
          <div className={styles.qr}>
            <QRCodeSVG value={uri} size={200} marginSize={2} title="คิวอาร์โค้ดสำหรับตั้งค่าแอปยืนยันตัวตน" />
          </div>
          <p>
            รหัสลับ: <code className={styles.secret}>{secretFrom(uri)}</code>
          </p>
          <TextField
            label="รหัส 6 หลักจากแอป"
            helper="กรอกตัวเลข 6 หลักที่แอปแสดง เพื่อยืนยันว่าตั้งค่าสำเร็จ"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            error={codeError}
          />
          <Button type="submit" icon={ShieldCheck} pending={pending}>
            ยืนยันรหัส
          </Button>
        </form>
      ) : null}

      {step === "backup" ? (
        <div className={styles.form}>
          <Banner tone="success">เปิดการยืนยันตัวตนสองชั้นแล้ว</Banner>
          <p>
            รหัสสำรองใช้เข้าสู่ระบบเมื่อโทรศัพท์หาย แต่ละรหัสใช้ได้ครั้งเดียว
            รหัสเหล่านี้จะแสดงเพียงครั้งนี้ครั้งเดียว กรุณาเก็บไว้ในที่ปลอดภัย
          </p>
          <ul className={styles.codes}>
            {backupCodes.map((backup) => (
              <li key={backup}>
                <code>{backup}</code>
              </li>
            ))}
          </ul>
          <Button variant="secondary" icon={Copy} onClick={copyBackupCodes}>
            คัดลอกรหัสสำรอง
          </Button>
          {copyMessage ? <Banner tone={copyMessage.tone}>{copyMessage.text}</Banner> : null}
          <Button icon={ShieldCheck} onClick={finish}>
            ฉันเก็บรหัสสำรองแล้ว
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

type PasskeyItem = { id: string; name?: string | null; createdAt: Date | string };

function PasskeyCard() {
  const [passkeys, setPasskeys] = useState<PasskeyItem[] | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const result = await authClient.passkey.listUserPasskeys();
      setPasskeys(result.data ?? []);
    } catch {
      setPasskeys([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดรายการเมื่อเปิดหน้า
    void load();
  }, [load]);

  async function add() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage(null);
    try {
      const result = await authClient.passkey.addPasskey();
      if (result.error) {
        setMessage({ tone: "error", text: failureMessage(result.error, MESSAGES.passkeyFailed) });
        return;
      }
      setMessage({ tone: "success", text: "เพิ่มลายนิ้วมือหรือใบหน้าบนเครื่องนี้แล้ว" });
      await load();
    } catch {
      setMessage({ tone: "error", text: MESSAGES.passkeyFailed });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <h2>ลายนิ้วมือหรือใบหน้า</h2>
      <p>เข้าสู่ระบบได้เร็วขึ้นโดยไม่ต้องพิมพ์รหัสผ่าน ใช้ได้เฉพาะเครื่องที่ลงทะเบียนไว้</p>
      {passkeys === null ? (
        <p>กำลังโหลดรายการ...</p>
      ) : passkeys.length === 0 ? (
        <p>ยังไม่มีเครื่องที่ลงทะเบียน</p>
      ) : (
        <ul className={styles.passkeys}>
          {passkeys.map((passkey) => (
            <li key={passkey.id}>
              <Fingerprint size={28} aria-hidden="true" />
              <span>
                {passkey.name?.trim() || "เครื่องที่ไม่มีชื่อ"} · เพิ่มเมื่อ {formatThaiDate(new Date(passkey.createdAt))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Button icon={Fingerprint} onClick={add} pending={pending}>
        เพิ่มลายนิ้วมือหรือใบหน้าบนเครื่องนี้
      </Button>
    </Card>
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
