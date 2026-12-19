"use client";

import { ImageOff } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/ui/Button";
import siteStyles from "../../site.module.css";
import styles from "./about-admin.module.css";

const ACCEPT = "image/jpeg,image/png,image/webp";

/** ตัวอัปโหลดภาพเดี่ยวเข้า /app/site/media สำหรับหน้าจัดการเกี่ยวกับเรา */
export function AboutMediaUploader({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string | null;
  disabled: boolean;
  onChange: (next: string | null) => void;
}) {
  const inputId = useId();
  const noteId = `${inputId}-note`;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/app/site/media", { method: "POST", body });
      const result = (await response.json()) as { ok: true; mediaId: string } | { ok: false; message: string };
      if (result.ok) onChange(result.mediaId);
      else setError(result.message);
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className={styles.imageBox}>
      <div className={siteStyles.imageHeader}>
        <label htmlFor={inputId} className={siteStyles.imageLabel}>
          {label}
        </label>
        <span className={siteStyles.mediaCountPill}>{value ? "มีภาพแล้ว" : "ยังไม่มีภาพ"}</span>
      </div>
      <p id={noteId} className={siteStyles.note}>
        ไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB{hint ? ` · ${hint}` : ""}
      </p>
      {value ? (
        <div className={siteStyles.singlePreviewWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างจากเส้นทางสื่อสำหรับเจ้าหน้าที่ */}
          <img className={styles.imagePreview} src={`/app/site/media/${value}`} alt={`ตัวอย่าง${label}`} />
          <div>
            <Button variant="secondary" icon={ImageOff} disabled={disabled || uploading} onClick={() => onChange(null)}>
              เอาภาพออก
            </Button>
          </div>
        </div>
      ) : null}
      <div className={siteStyles.fileDropBox}>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPT}
          className={styles.fileInput}
          aria-describedby={error ? `${inputId}-error ${noteId}` : noteId}
          disabled={disabled || uploading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      </div>
      {uploading ? <p role="status" className={siteStyles.note}>กำลังอัปโหลดภาพ กรุณารอสักครู่</p> : null}
      {error ? (
        <p id={`${inputId}-error`} role="alert" className={siteStyles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
