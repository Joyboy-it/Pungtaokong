"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { LANGUAGE_LABEL, LANGUAGES, translate, type Language } from "@/i18n";
import { setPublicLanguageAction } from "@/i18n/actions";
import { Banner } from "@/ui/Banner";
import { setLanguageAction } from "./actions";
import styles from "./LanguageControl.module.css";

/** แถบเลือกภาษา ชื่อภาษาคงเป็นภาษาของตัวเอง บันทึกแล้วรีเฟรชทั้งหน้า */
export function LanguageControl({
  language,
  onChange,
  mode,
}: {
  language: Language;
  onChange: (language: Language) => void;
  mode: "account" | "public";
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  async function choose(next: Language) {
    if (busy.current || next === language) return;
    busy.current = true;
    const previous = language;
    setError(null);
    onChange(next);
    try {
      const result = mode === "account" ? await setLanguageAction(next) : await setPublicLanguageAction(next);
      if (!result.ok) {
        onChange(previous);
        setError(translate(previous, "shell.languageInvalid"));
        return;
      }
      router.refresh();
    } catch {
      onChange(previous);
      setError(translate(previous, "shell.languageInvalid"));
    } finally {
      busy.current = false;
    }
  }

  return (
    <div role="group" aria-labelledby="language-label" className={styles.group} data-mode={mode}>
      <div className={styles.bar}>
        <span id="language-label" className={styles.label}>
          <Languages size={20} strokeWidth={2} aria-hidden="true" />
          {translate(language, "language.label")}
        </span>
        <div className={styles.options}>
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              className={styles.option}
              aria-pressed={option === language}
              onClick={() => choose(option)}
            >
              {LANGUAGE_LABEL[option]}
            </button>
          ))}
        </div>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
    </div>
  );
}
