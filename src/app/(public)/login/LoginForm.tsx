"use client";

import { ArrowLeft, Eye, EyeOff, Fingerprint, KeyRound, LogIn, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { errorKind, loginMessage } from "./messages";
import styles from "./LoginForm.module.css";

type Step = "choose" | "code";
type Pending = "passkey" | "password" | "code" | null;

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("choose");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | undefined>();
  // กันกดซ้ำก่อนที่ React จะวาดปุ่มที่หยุดทำงานใหม่
  const busy = useRef(false);
  const codeFormRef = useRef<HTMLFormElement>(null);

  /** รันคำสั่งทีละอย่าง ปุ่มค้างสถานะ "กำลังทำ" ต่อไปเมื่อสำเร็จ จนกว่าหน้าจะเปลี่ยน */
  async function run(kind: Exclude<Pending, null>, action: () => Promise<boolean>) {
    if (busy.current) return;
    busy.current = true;
    setPending(kind);
    setMessage(null);
    setCodeError(undefined);
    let navigating = false;
    try {
      navigating = await action();
    } catch {
      setMessage(loginMessage("network"));
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(null);
        focusFirstInvalidSoon(codeFormRef.current);
      }
    }
  }

  function signInWithPasskey() {
    return run("passkey", async () => {
      const result = await authClient.signIn.passkey();
      if (result.error) {
        setMessage(loginMessage(result.error.status === 429 ? "locked" : "passkey_failed"));
        return false;
      }
      router.push("/app");
      return true;
    });
  }

  function signInWithPassword(event: FormEvent) {
    event.preventDefault();
    return run("password", async () => {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setMessage(loginMessage(errorKind(result.error, "invalid_credentials")));
        return false;
      }
      if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setStep("code");
        return false;
      }
      router.push("/app");
      return true;
    });
  }

  function switchCodeMode() {
    setUseBackupCode((current) => !current);
    setCode("");
    setCodeError(undefined);
  }

  function verifyCode(event: FormEvent) {
    event.preventDefault();
    return run("code", async () => {
      const trimmed = code.trim();
      const result = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: trimmed })
        : await authClient.twoFactor.verifyTotp({ code: trimmed });
      if (result.error) {
        const kind = errorKind(result.error, useBackupCode ? "invalid_backup_code" : "invalid_code");
        if (kind === "invalid_code" || kind === "invalid_backup_code") {
          setCodeError(loginMessage(kind));
        } else {
          setMessage(loginMessage(kind));
        }
        return false;
      }
      router.push("/app");
      return true;
    });
  }

  if (step === "code") {
    return (
      <form ref={codeFormRef} onSubmit={verifyCode} className={styles.form} noValidate>
        <h1>ยืนยันตัวตนอีกขั้น</h1>
        <p className={styles.account}>บัญชี: {email.trim()}</p>
        {message ? <Banner tone="error">{message}</Banner> : null}
        {useBackupCode ? (
          <TextField
            key="backup"
            label="รหัสสำรอง"
            helper="กรอกรหัสสำรองหนึ่งรหัสที่จดไว้ตอนตั้งค่า (ใช้ได้รหัสละครั้งเดียว)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            error={codeError}
          />
        ) : (
          <TextField
            key="totp"
            label="รหัส 6 หลักจากแอปยืนยันตัวตน"
            helper="เปิดแอปยืนยันตัวตนบนโทรศัพท์ แล้วกรอกตัวเลข 6 หลักที่เห็น"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            error={codeError}
          />
        )}
        <Button type="submit" icon={ShieldCheck} pending={pending === "code"}>
          ยืนยันรหัส
        </Button>
        <Button
          variant="secondary"
          icon={useBackupCode ? Smartphone : KeyRound}
          onClick={switchCodeMode}
          disabled={pending !== null}
        >
          {useBackupCode ? "ใช้รหัสจากแอปแทน" : "ใช้รหัสสำรองแทน (โทรศัพท์หาย)"}
        </Button>
      </form>
    );
  }

  return (
    <div className={styles.form}>
      <h1>เข้าสู่ระบบ</h1>
      {message ? <Banner tone="error">{message}</Banner> : null}

      <Button icon={Fingerprint} onClick={signInWithPasskey} pending={pending === "passkey"} disabled={pending !== null}>
        เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้า
      </Button>

      <p className={styles.or}>หรือเข้าด้วยอีเมลและรหัสผ่าน</p>

      <form onSubmit={signInWithPassword} className={styles.fields} noValidate>
        <TextField
          label="อีเมล"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
        />
        <TextField
          label="รหัสผ่าน"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <Button
          variant="secondary"
          icon={showPassword ? EyeOff : Eye}
          onClick={() => setShowPassword((shown) => !shown)}
        >
          {showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        </Button>
        <Button type="submit" variant="secondary" icon={LogIn} pending={pending === "password"} disabled={pending !== null}>
          เข้าสู่ระบบ
        </Button>
      </form>

      <Link href="/" className={styles.back}>
        <ArrowLeft size={24} aria-hidden="true" />
        <span>กลับหน้าแรก</span>
      </Link>
    </div>
  );
}
