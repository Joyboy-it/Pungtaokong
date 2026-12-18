"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { DragEvent } from "react";
import styles from "./photo-drop.module.css";

export function PhotoDrop({
  id = "sale-photo",
  file,
  existingUrl,
  error,
  onPick,
  onClear,
}: {
  id?: string;
  file: File | null;
  existingUrl: string | null;
  error?: string;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const ownedUrl = useRef<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pickedUrl, setPickedUrl] = useState<string | null>(null);

  useEffect(() => {
    const owned = ownedUrl;
    return () => {
      if (owned.current) URL.revokeObjectURL(owned.current);
    };
  }, []);

  const shown = file ? pickedUrl : existingUrl;

  function take(next: File | undefined) {
    if (!next) return;
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    const url = URL.createObjectURL(next);
    ownedUrl.current = url;
    setPickedUrl(url);
    onPick(next);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    take(event.dataTransfer.files[0]);
  }

  return (
    <div className={styles.field}>
      <span className={styles.label} id={`${id}-label`}>
        รูปถ่ายสมาชิก
      </span>
      <label
        htmlFor={id}
        className={styles.zone}
        data-drag={dragging ? "true" : "false"}
        data-invalid={error ? "true" : "false"}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setDragging(false);
        }}
        onDrop={onDrop}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- พรีวิวไฟล์ที่เลือกหรือรูปจากเส้นทางที่ตรวจสิทธิ์เอง
          <img className={styles.preview} src={shown} alt="รูปถ่ายสมาชิกที่เลือก" />
        ) : (
          <span className={styles.empty}>
            <ImagePlus size={28} strokeWidth={1.75} aria-hidden="true" />
            <span className={styles.emptyTitle}>ลากรูปมาวางที่นี่</span>
            <span className={styles.emptyHint}>หรือกดเพื่อเลือกไฟล์ · JPEG หรือ PNG ไม่เกิน 10 MB</span>
          </span>
        )}
        <input
          ref={inputRef}
          id={id}
          className={styles.input}
          type="file"
          accept="image/jpeg,image/png"
          aria-labelledby={`${id}-label`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            take(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {shown ? (
        <button
          type="button"
          className={styles.clear}
          onClick={() => {
            if (inputRef.current) inputRef.current.value = "";
            if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
            ownedUrl.current = null;
            setPickedUrl(null);
            onClear();
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          {file ? "ไม่ใช้รูปที่เลือก" : "ลบรูปเมื่อบันทึก"}
        </button>
      ) : null}
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
