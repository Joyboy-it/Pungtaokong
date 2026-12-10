"use client";

import { Eye, EyeOff, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { normalizeUsername } from "@/modules/identity/internal/username";
import { createUserAction } from "../actions";
import { identityErrorMessage } from "../labels";
import styles from "../users.module.css";

export function NewUserForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; username?: string; email?: string; password?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setMessage(null);
    const next: typeof errors = {};
    if (name.trim().length === 0) next.name = "กรุณากรอกชื่อ-นามสกุล";
    if (!normalizeUsername(username)) next.username = identityErrorMessage("INVALID_USERNAME");
    if (email.trim().length === 0) next.email = "กรุณากรอกอีเมล";
    if (password.length < MIN_PASSWORD_LENGTH) next.password = `รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`;
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return;
    }

    busy.current = true;
    setPending(true);
    let navigating = false;
    try {
      const result = await createUserAction({ name, username, email, password });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setPassword("");
      navigating = true;
      router.push(`/app/settings/users/${result.userId}`);
    } catch {
      setMessage("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
      {message ? <Banner tone="error">{message}</Banner> : null}
      <TextField label="ชื่อ-นามสกุล" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" error={errors.name} />
      <TextField
        label="ชื่อผู้ใช้"
        helper="ใช้ตอนเข้าสู่ระบบ ตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีดล่าง เช่น somchai"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.username}
      />
      <TextField
        label="อีเมล"
        helper="ที่อยู่ของบัญชี ไม่ต้องพิมพ์ทุกครั้งที่เข้าสู่ระบบ"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="off"
        error={errors.email}
      />
      <TextField
        label="รหัสผ่านเริ่มต้น"
        helper={`อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร แจ้งให้ผู้ใช้ทราบด้วยตนเอง`}
        type={show ? "text" : "password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        error={errors.password}
      />
      <div className={styles.cardActions}>
        <Button variant="secondary" icon={show ? EyeOff : Eye} onClick={() => setShow((shown) => !shown)}>
          {show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        </Button>
        <Button type="submit" icon={UserPlus} pending={pending}>
          เพิ่มผู้ใช้
        </Button>
      </div>
    </form>
  );
}
