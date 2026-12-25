"use client";

import { Check, ChevronDown, ChevronUp, Image, ImageOff, ImagePlus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { FieldSpec } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { DateField } from "@/ui/DateField";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { SelectField } from "@/ui/SelectField";
import { TextAreaField } from "@/ui/TextAreaField";
import { TextField } from "@/ui/TextField";
import styles from "../site.module.css";
import { AlbumItemsField } from "./AlbumItemsField";
import { PdfPagesField } from "./PdfPagesField";

export type FormValues = Record<string, string>;
export type SubmitResult = { ok: true } | { ok: false; message: string };

const ACCEPT = "image/jpeg,image/png,image/webp";

/** ค่าเริ่มต้นของช่องที่ว่าง: ช่องเลือกที่ต้องกรอกใช้ตัวเลือกแรก */
export function withDefaults(fields: FieldSpec[], values: FormValues): FormValues {
  const result: FormValues = {};
  for (const field of fields) {
    const own = values[field.name] ?? "";
    result[field.name] = own === "" && field.type === "select" && field.required ? (field.options?.[0]?.value ?? "") : own;
  }
  if ("coverMediaId" in values) result.coverMediaId = values.coverMediaId ?? "";
  return result;
}

function ImageField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FieldSpec;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(undefined);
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
      if (input.current) input.current.value = "";
    }
  }

  const inputId = `image-${field.name}`;
  const noteId = `${inputId}-note`;
  return (
    <div className={styles.image}>
      <div className={styles.imageHeader}>
        <label htmlFor={inputId} className={styles.imageLabel}>
          {field.label}
        </label>
        <span className={styles.mediaCountPill}>{value ? "มีภาพแล้ว" : "ยังไม่มีภาพ"}</span>
      </div>
      <p id={noteId} className={styles.note}>
        ไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB
        {field.hint ? ` ${field.hint}` : ""}
      </p>
      {value ? (
        <div className={styles.singlePreviewWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างจากเส้นทางที่ตรวจสิทธิ์ ไม่ผ่าน next/image */}
          <img className={styles.imagePreview} src={`/app/site/media/${value}`} alt="ตัวอย่างภาพที่เลือก" />
          <div>
            <Button variant="secondary" icon={ImageOff} disabled={disabled || uploading} onClick={() => onChange("")}>
              เอาภาพออก
            </Button>
          </div>
        </div>
      ) : null}
      <div className={styles.fileDropBox}>
        <input
          ref={input}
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
      {uploading ? <p role="status" className={styles.note}>กำลังอัปโหลดภาพ กรุณารอสักครู่</p> : null}
      {error ? (
        <p id={`${inputId}-error`} role="alert" className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

const GALLERY_LIMIT = 12;

function splitIds(value: string): string[] {
  return value.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
}

function GalleryField({
  field,
  value,
  cover,
  onChange,
  disabled,
}: {
  field: FieldSpec;
  value: string;
  cover: string;
  onChange: (gallery: string, cover: string) => void;
  disabled: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);
  const ids = splitIds(value);

  function write(next: string[], nextCover = cover) {
    const chosen = next.includes(nextCover) ? nextCover : (next[0] ?? "");
    onChange(next.join(","), chosen);
  }

  async function upload(file: File) {
    if (ids.length >= GALLERY_LIMIT) {
      setError(`อัลบั้มภาพมีได้ไม่เกิน ${GALLERY_LIMIT} ภาพ`);
      return;
    }
    setUploading(true);
    setError(undefined);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/app/site/media", { method: "POST", body });
      const result = (await response.json()) as { ok: true; mediaId: string } | { ok: false; message: string };
      if (result.ok) write([...ids, result.mediaId], cover || result.mediaId);
      else setError(result.message);
    } catch {
      setError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...ids];
    const target = index + direction;
    const current = next[index];
    const swap = next[target];
    if (current === undefined || swap === undefined) return;
    next[index] = swap;
    next[target] = current;
    write(next);
  }

  const inputId = `images-${field.name}`;
  return (
    <div className={styles.image}>
      <div className={styles.imageHeader}>
        <label htmlFor={inputId} className={styles.imageLabel}>
          {field.label}
        </label>
        <span className={styles.mediaCountPill}>
          {ids.length} / {GALLERY_LIMIT} ภาพ
        </span>
      </div>
      <p className={styles.note}>
        ไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB ได้ไม่เกิน {GALLERY_LIMIT} ภาพ
        {field.hint ? ` ${field.hint}` : ""}
      </p>
      {ids.length > 0 ? (
        <ul className={styles.gallery}>
          {ids.map((id, index) => (
            <li key={`${id}-${index}`} className={styles.galleryItem} data-cover={id === cover ? "true" : undefined}>
              <div className={styles.galleryThumbWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างจากเส้นทางที่ตรวจสิทธิ์ ไม่ผ่าน next/image */}
                <img className={styles.galleryThumb} src={`/app/site/media/${id}`} alt="" />
                {id === cover ? <span className={styles.coverTag}>ภาพปก</span> : null}
              </div>
              <div className={styles.galleryActions}>
                <Button
                  variant={id === cover ? "primary" : "secondary"}
                  icon={id === cover ? Check : Image}
                  disabled={disabled || id === cover}
                  aria-pressed={id === cover}
                  onClick={() => write(ids, id)}
                >
                  {id === cover ? "ภาพปก" : "ใช้เป็นภาพปก"}
                </Button>
                <Button variant="secondary" icon={ChevronUp} disabled={disabled || index === 0} onClick={() => move(index, -1)}>
                  เลื่อนขึ้น
                </Button>
                <Button variant="secondary" icon={ChevronDown} disabled={disabled || index === ids.length - 1} onClick={() => move(index, 1)}>
                  เลื่อนลง
                </Button>
                <Button
                  variant="secondary"
                  icon={ImageOff}
                  disabled={disabled}
                  onClick={() => {
                    const next = ids.filter((_, item) => item !== index);
                    const replacement = id === cover ? (ids[index + 1] ?? ids[index - 1] ?? "") : cover;
                    write(next, replacement);
                  }}
                >
                  เอาภาพออก
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.fileDropBox}>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={ACCEPT}
          className={styles.fileInput}
          disabled={disabled || uploading || ids.length >= GALLERY_LIMIT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <div>
          <Button variant="secondary" icon={ImagePlus} disabled={disabled || uploading || ids.length >= GALLERY_LIMIT} onClick={() => input.current?.click()}>
            เพิ่มภาพ
          </Button>
        </div>
      </div>
      {uploading ? <p role="status" className={styles.note}>กำลังอัปโหลดภาพ กรุณารอสักครู่</p> : null}
      {error ? (
        <p role="alert" className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FieldsForm({
  fields,
  initial,
  submitLabel,
  onSubmit,
  onSaved,
  disabled = false,
  extra,
  idPrefix,
  savedMessage = "บันทึกฉบับร่างแล้ว ยังไม่แสดงบนเว็บจนกว่าผู้เผยแพร่จะเผยแพร่",
}: {
  fields: FieldSpec[];
  initial: FormValues;
  submitLabel: string;
  onSubmit: (values: FormValues) => Promise<SubmitResult>;
  onSaved?: () => void;
  disabled?: boolean;
  /** ปุ่มเพิ่มเติมข้างปุ่มบันทึก */
  extra?: ReactNode;
  idPrefix: string;
  /** ข้อความหลังบันทึกสำเร็จ */
  savedMessage?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => withDefaults(fields, initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const set = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => (current[name] ? { ...current, [name]: "" } : current));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || disabled) return;
    setNotice(null);
    const missing: Record<string, string> = {};
    for (const field of fields) {
      if (field.required && field.type !== "checkbox" && (values[field.name] ?? "").trim() === "") {
        missing[field.name] = `กรุณากรอก${field.label}`;
      }
    }
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstInvalidSoon(formRef.current);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await onSubmit(values);
      if (result.ok) {
        setNotice({ tone: "success", text: savedMessage });
        router.refresh();
        onSaved?.();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className={styles.form} noValidate>
      {notice ? (
        <div className={styles.banner}>
          <Banner tone={notice.tone}>{notice.text}</Banner>
        </div>
      ) : null}
      {fields.map((field) => {
        const id = `${idPrefix}-${field.name}`;
        const value = values[field.name] ?? "";
        const error = errors[field.name] || undefined;
        const label = field.required ? `${field.label} (ต้องกรอก)` : field.label;
        switch (field.type) {
          case "text":
            return (
              <TextField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                value={value}
                disabled={disabled}
                autoComplete="off"
                onChange={(e) => set(field.name, e.target.value)}
              />
            );
          case "number":
            return (
              <TextField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                value={value}
                disabled={disabled}
                inputMode="numeric"
                autoComplete="off"
                onChange={(e) => set(field.name, e.target.value)}
              />
            );
          case "money":
            return (
              <TextField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                value={value}
                disabled={disabled}
                inputMode="decimal"
                autoComplete="off"
                onChange={(e) => set(field.name, e.target.value)}
              />
            );
          case "textarea":
            return (
              <TextAreaField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                rows={field.rows}
                value={value}
                disabled={disabled}
                onChange={(e) => set(field.name, e.target.value)}
              />
            );
          case "date":
            return (
              <DateField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                value={value}
                shortcuts={false}
                onChange={(next) => set(field.name, next)}
              />
            );
          case "select":
            return (
              <SelectField
                key={field.name}
                id={id}
                label={label}
                helper={field.hint}
                error={error}
                value={value}
                disabled={disabled}
                options={field.options ?? []}
                onChange={(e) => set(field.name, e.target.value)}
              />
            );
          case "checkbox":
            return (
              <label key={field.name} className={styles.check}>
                <input
                  type="checkbox"
                  checked={value === "true"}
                  disabled={disabled}
                  onChange={(e) => set(field.name, e.target.checked ? "true" : "")}
                />
                <span>{field.label}</span>
              </label>
            );
          case "image":
            return <ImageField key={field.name} field={field} value={value} disabled={disabled} onChange={(next) => set(field.name, next)} />;
          case "images":
            return (
              <GalleryField
                key={field.name}
                field={field}
                value={value}
                cover={values.coverMediaId ?? ""}
                disabled={disabled}
                onChange={(gallery, nextCover) => setValues((current) => ({ ...current, [field.name]: gallery, coverMediaId: nextCover }))}
              />
            );
          case "albumItems":
            return (
              <AlbumItemsField
                key={field.name}
                field={field}
                value={value}
                cover={values.coverMediaId ?? ""}
                disabled={disabled}
                onChange={(itemsJson, nextCover) => setValues((current) => ({ ...current, [field.name]: itemsJson, coverMediaId: nextCover }))}
              />
            );
          case "pdfPages":
            return <PdfPagesField key={field.name} id={id} field={field} value={value} error={error} disabled={disabled} onChange={(next) => set(field.name, next)} />;
        }
      })}
      <div className={styles.formActionsBar}>
        <Button type="submit" icon={Save} pending={pending} disabled={disabled}>
          {submitLabel}
        </Button>
        {extra}
      </div>
    </form>
  );
}
