"use client";

import { ArrowLeft, Eye, EyeOff, Info, LogIn, MessageCircle } from "lucide-react";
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

export function LoginForm({
  language = "th",
  lineLoginConfigured = false,
  lineError = null,
}: {
  language?: Language;
  lineLoginConfigured?: boolean;
  lineError?: "unlinked" | "unavailable" | null;
}) {
  const router = useRouter();
  const [currentLanguage, setCurrentLanguage] = useState<Language>(language);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [method, setMethod] = useState<"line" | "password">(lineError === "unlinked" ? "password" : "line");
  const [message, setMessage] = useState<string | null>(lineError ? translate(language, lineError === "unlinked" ? "login.lineUnlinked" : "login.lineUnavailable") : null);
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
        const value = identifier.trim();
        const result = value.includes("@")
          ? await authClient.signIn.email({ email: value, password })
          : await authClient.signIn.username({ username: value, password });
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

  function signInWithLine() {
    if (!lineLoginConfigured) {
      setMessage(translate(currentLanguage, "login.lineUnavailable"));
      return;
    }
    void authClient.signIn.social({ provider: "line", callbackURL: "/app", errorCallbackURL: "/login" });
  }

  const lineTab = translate(currentLanguage, "login.tabLine");
  const passwordTab = translate(currentLanguage, "login.tabPassword");

  return (
    <div className={styles.form}>
      <LanguageControl language={currentLanguage} onChange={setCurrentLanguage} mode="public" />
      <header className={styles.heading}>
        <h1 className={styles.title}>{translate(currentLanguage, "login.title")}</h1>
        <p className={styles.lead}>{translate(currentLanguage, "login.lead")}</p>
      </header>
      <div className={styles.tabs} role="tablist" aria-label={translate(currentLanguage, "login.title")}>
        <button
          id="login-tab-line"
          type="button"
          role="tab"
          aria-selected={method === "line"}
          aria-controls="login-panel-line"
          className={method === "line" ? styles.tabOn : styles.tab}
          onClick={() => setMethod("line")}
        >
          <MessageCircle size={20} strokeWidth={2} aria-hidden="true" className={styles.lineTabIcon} />
          <span>{lineTab}</span>
        </button>
        <button
          id="login-tab-password"
          type="button"
          role="tab"
          aria-selected={method === "password"}
          aria-controls="login-panel-password"
          className={method === "password" ? styles.tabOn : styles.tab}
          onClick={() => setMethod("password")}
        >
          <LogIn size={20} strokeWidth={2} aria-hidden="true" />
          <span>{passwordTab}</span>
        </button>
      </div>
      {message ? <Banner tone="error">{message}</Banner> : null}

      <div className={styles.tabBody}>
        {method === "line" ? (
          <div id="login-panel-line" className={styles.linePane} role="tabpanel" aria-labelledby="login-tab-line">
            <p className={styles.hint}>
              <Info size={20} strokeWidth={2} aria-hidden="true" className={styles.hintIcon} />
              <span>{translate(currentLanguage, "login.lineHint")}</span>
            </p>
            <Button className={styles.lineButton} icon={MessageCircle} onClick={signInWithLine} disabled={pending}>
              {translate(currentLanguage, "login.line")}
            </Button>
          </div>
        ) : (
          <form
            id="login-panel-password"
            onSubmit={signInWithPassword}
            className={styles.fields}
            role="tabpanel"
            aria-labelledby="login-tab-password"
            noValidate
          >
            <TextField
              label={translate(currentLanguage, "login.identifier")}
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
            />
            <div className={styles.passwordField}>
              <label htmlFor="login-password" className={styles.passwordLabel}>
                {translate(currentLanguage, "login.password")}
              </label>
              <div className={styles.passwordBox}>
                <input
                  id="login-password"
                  className={styles.passwordInput}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((shown) => !shown)}
                  disabled={pending}
                >
                  {showPassword ? (
                    <EyeOff size={18} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Eye size={18} strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>
                    {showPassword ? translate(currentLanguage, "login.hidePassword") : translate(currentLanguage, "login.showPassword")}
                  </span>
                </button>
              </div>
            </div>
            <Button type="submit" className={styles.submitButton} icon={LogIn} pending={pending} disabled={pending}>
              {translate(currentLanguage, "login.title")}
            </Button>
          </form>
        )}
      </div>

      <div className={styles.foot}>
        <Link href="/" className={styles.back}>
          <ArrowLeft size={22} aria-hidden="true" />
          <span>{translate(currentLanguage, "login.back")}</span>
        </Link>
      </div>
    </div>
  );
}
