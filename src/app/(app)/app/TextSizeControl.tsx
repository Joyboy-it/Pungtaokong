"use client";

import { Type } from "lucide-react";
import { useRef, useState } from "react";
import type { TextSize } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { setTextSizeAction } from "./actions";
import styles from "./TextSizeControl.module.css";

const OPTIONS: { size: TextSize; label: string }[] = [
  { size: "normal", label: "ปกติ" },
  { size: "large", label: "ใหญ่" },
  { size: "xlarge", label: "ใหญ่มาก" },
];

/** ปุ่มเลือกขนาดตัวอักษร เปลี่ยนทันทีบนหน้าจอ แล้วบันทึกไว้กับบัญชี */
export function TextSizeControl({ size, onChange }: { size: TextSize; onChange: (size: TextSize) => void }) {
  const [error, setError] = useState<string | null>(null);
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
      setError("บันทึกขนาดตัวอักษรไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      busy.current = false;
    }
  }

  return (
    <div role="group" aria-labelledby="text-size-label" className={styles.group}>
      <p id="text-size-label" className={styles.label}>
        ขนาดตัวอักษร
      </p>
      <div className={styles.options}>
        {OPTIONS.map((option) => (
          <Button
            key={option.size}
            icon={Type}
            variant={option.size === size ? "primary" : "secondary"}
            aria-pressed={option.size === size}
            onClick={() => choose(option.size)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
    </div>
  );
}
