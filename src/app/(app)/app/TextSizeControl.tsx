"use client";

import { Type } from "lucide-react";
import { useRef, useState } from "react";
import { translate, type MessageKey } from "@/i18n";
import { useLanguage } from "@/i18n/context";
import type { TextSize } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { setTextSizeAction } from "./actions";
import styles from "./TextSizeControl.module.css";

const OPTIONS: { size: TextSize; label: MessageKey }[] = [
  { size: "normal", label: "textSize.normal" },
  { size: "large", label: "textSize.large" },
  { size: "xlarge", label: "textSize.xlarge" },
];

/** แถบเลือกขนาดตัวอักษรแถวเดียว เปลี่ยนทันทีบนหน้าจอ แล้วบันทึกไว้กับบัญชี */
export function TextSizeControl({ size, onChange }: { size: TextSize; onChange: (size: TextSize) => void }) {
  const [error, setError] = useState<string | null>(null);
  const language = useLanguage();
  const busy = useRef(false);

  async function choose(next: TextSize) {
    if (busy.current || next === size) return;
    busy.current = true;
    const previous = size;
    setError(null);
    onChange(next);
    try {
      const result = await setTextSizeAction(next);
      if (!result.ok) {
        onChange(previous);
        setError(result.message);
      }
    } catch {
      onChange(previous);
      setError(translate(language, "textSize.saveFailed"));
    } finally {
      busy.current = false;
    }
  }

  return (
    <div role="group" aria-labelledby="text-size-label" className={styles.group}>
      <div className={styles.bar}>
        <span id="text-size-label" className={styles.label}>
          <Type size={20} strokeWidth={2} aria-hidden="true" />
          {translate(language, "textSize.label")}
        </span>
        <div className={styles.options}>
          {OPTIONS.map((option) => (
            <button
              key={option.size}
              type="button"
              className={styles.option}
              aria-pressed={option.size === size}
              onClick={() => choose(option.size)}
            >
              {translate(language, option.label)}
            </button>
          ))}
        </div>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
    </div>
  );
}
