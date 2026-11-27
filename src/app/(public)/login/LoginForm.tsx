"use client";

import { ArrowLeft, Eye, EyeOff, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { translate, type Language } from "@/i18n";
import { syncLanguageCookieAction } from "@/i18n/actions";
import { authClient } from "@/lib/auth-client";
import { LanguageControl } from "@/app/(app)/app/LanguageControl";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { TextField } from "@/ui/TextField";
import { errorKind, loginMessage } from "./messages";
import styles from "./LoginForm.module.css";

export function LoginForm({ language = "th" }: { language?: Language }) {
  const router = useRouter();
  const [currentLanguage, setCurrentLanguage] = useState<Language>(language);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // กันกดซ้ำก่อนที่ React จะวาดปุ่มที่หยุดทำงานใหม่
  const busy = useRef(false);

  function signInWithPassword(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage(null);
    void (async () => {
      let navigating = false;
      try {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (result.error) {
          setMessage(loginMessage(errorKind(result.error, "invalid_credentials")));
          return;
        }
        navigating = true;
        await syncLanguageCookieAction();
        router.push("/app");
      } catch {
        setMessage(loginMessage("network"));
      } finally {
        if (!navigating) {
          busy.current = false;
          setPending(false);
        }
      }
    })();
  }

  return (
    <div className={styles.form}>
      <LanguageControl language={currentLanguage} onChange={setCurrentLanguage} mode="public" />
      <h1>{translate(currentLanguage, "login.title")}</h1>
      {message ? <Banner tone="error">{message}</Banner> : null}

      <form onSubmit={signInWithPassword} className={styles.fields} noValidate>
        <TextField
          label={translate(currentLanguage, "login.email")}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
        />
        <TextField
          label={translate(currentLanguage, "login.password")}
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <Button
          variant="secondary"
          icon={showPassword ? EyeOff : Eye}
          onClick={() => setShowPassword((shown) => !shown)}
          disabled={pending}
        >
          {showPassword ? translate(currentLanguage, "login.hidePassword") : translate(currentLanguage, "login.showPassword")}
        </Button>
        <Button type="submit" icon={LogIn} pending={pending} disabled={pending}>
          {translate(currentLanguage, "login.title")}
        </Button>
      </form>

      <Link href="/" className={styles.back}>
        <ArrowLeft size={24} aria-hidden="true" />
        <span>{translate(currentLanguage, "login.back")}</span>
      </Link>
    </div>
  );
}
