"use client";

import { Download, RotateCcw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FieldSpec } from "@/modules/site-content/kinds";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import styles from "../site.module.css";
import { computeFingerprint, httpBookUploadApi, precheckFile, runBookUpload } from "./book-upload-client";
import type { BookUploadApi, PageState, PdfPageSource, PipelineResult } from "./book-upload-client";
import { PdfOpenError, openPdf } from "./pdf-source";

const STORAGE_KEY = "site-book-upload";

type Phase = "idle" | "running" | "failed" | "error";

type Props = {
  field: FieldSpec;
  /** รหัสงานอัปโหลดที่ผูกกับหนังสือนี้แล้ว (ค่าฟอร์ม) ว่าง = ยังไม่มีไฟล์ */
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
  id: string;
  /** ตัวแทนสำหรับทดสอบ */
  api?: BookUploadApi;
  openPdfFile?: (file: File) => Promise<PdfPageSource>;
};

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

function etaText(milliseconds: number): string {
  const minutes = Math.ceil(milliseconds / 60000);
  return minutes <= 1 ? "เหลือประมาณ 1 นาที" : `เหลือประมาณ ${minutes} นาที`;
}

/** ช่องอัปโหลด PDF ของหนังสือ: แปลงและอัปโหลดทีละหน้า ต่อจากที่ค้างได้ ลองเฉพาะหน้าที่ล้มเหลว และยกเลิกได้ (ADR 0015) */
export function PdfPagesField({ field, value, onChange, disabled, error, id, api = httpBookUploadApi, openPdfFile = openPdf }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [pages, setPages] = useState<PageState[]>([]);
  const [source, setSource] = useState({ sent: 0, total: 0 });
  const [message, setMessage] = useState<string | undefined>();
  const [failed, setFailed] = useState<number[]>([]);
  const [eta, setEta] = useState<string | undefined>();
  const [coverThumb, setCoverThumb] = useState<string | undefined>();
  const [pending, setPending] = useState<{ id: string; fileName: string; done: number; total: number } | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const fileRef = useRef<File | null>(null);
  const sessionId = useRef<string | null>(null);
  const pdfRef = useRef<PdfPageSource | null>(null);
  const startedAt = useRef(0);
  const doneAtStart = useRef(0);
  const pageStates = useRef<PageState[]>([]);

  // งานที่ค้างจากก่อนรีเฟรช: ให้เลือกไฟล์เดิมเพื่อทำต่อ (เบราว์เซอร์เก็บสิทธิ์อ่านไฟล์ข้ามการรีเฟรชไม่ได้)
  useEffect(() => {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    let id: string;
    let fileName: string;
    try {
      ({ id, fileName } = JSON.parse(saved) as { id: string; fileName: string });
    } catch {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    const abort = new AbortController();
    api
      .getState(id, abort.signal)
      .then((state) => {
        if (state.status === "uploading") setPending({ id, fileName, done: state.donePages.length, total: state.pageCount });
        else window.sessionStorage.removeItem(STORAGE_KEY);
      })
      .catch(() => {
        if (!abort.signal.aborted) window.sessionStorage.removeItem(STORAGE_KEY);
      });
    return () => abort.abort();
  }, [api]);

  // กันปิดแท็บกลางทาง (งานต่อได้ แต่ต้องเลือกไฟล์ซ้ำ)
  useEffect(() => {
    if (phase !== "running") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);

  useEffect(
    () => () => {
      controller.current?.abort();
      void pdfRef.current?.close();
    },
    [],
  );

  const closePdf = useCallback(async () => {
    const current = pdfRef.current;
    pdfRef.current = null;
    await current?.close();
  }, []);

  const applyPage = useCallback((pageNo: number, state: PageState, text?: string, thumbMediaId?: string) => {
    pageStates.current[pageNo - 1] = state;
    setPages([...pageStates.current]);
    if (state === "done") {
      if (pageNo === 1 && thumbMediaId) setCoverThumb(thumbMediaId);
      const doneNow = pageStates.current.filter((item) => item === "done").length;
      const doneThisRun = doneNow - doneAtStart.current;
      const remaining = pageStates.current.length - doneNow;
      if (doneThisRun >= 3 && remaining > 0) {
        const perPage = (Date.now() - startedAt.current) / doneThisRun;
        setEta(etaText(perPage * remaining));
      }
    }
    if (state === "failed") setFailed((current) => (current.includes(pageNo) ? current : [...current, pageNo].sort((a, b) => a - b)));
    else setFailed((current) => (current.includes(pageNo) ? current.filter((item) => item !== pageNo) : current));
    if (text) setMessage(text);
  }, []);

  const finish = useCallback(
    async (result: PipelineResult) => {
      await closePdf();
      if (result.ok) {
        window.sessionStorage.removeItem(STORAGE_KEY);
        setPending(null);
        setPhase("idle");
        setMessage(undefined);
        onChange(result.upload.id);
        return;
      }
      if (result.reason === "cancelled") return;
      setMessage(result.message);
      setPhase(result.reason === "failed-pages" ? "failed" : "error");
    },
    [closePdf, onChange],
  );

  const run = useCallback(
    async (file: File) => {
      setCancelled(false);
      setMessage(undefined);
      setFailed([]);
      setEta(undefined);
      setPhase("running");
      const abort = new AbortController();
      controller.current = abort;
      fileRef.current = file;
      sessionId.current = null;
      try {
        const blocked = await precheckFile(file);
        if (blocked) {
          setPhase("error");
          setMessage(blocked);
          return;
        }
        const pdf = await openPdfFile(file);
        pdfRef.current = pdf;
        const fingerprint = await computeFingerprint(file, pdf.pageCount);
        pageStates.current = Array<PageState>(pdf.pageCount).fill("pending");
        setPages([...pageStates.current]);
        setSource({ sent: 0, total: file.size });
        startedAt.current = Date.now();
        const result = await runBookUpload({
          file,
          pdf,
          api,
          fingerprint,
          signal: abort.signal,
          events: {
            onSession: (info) => {
              sessionId.current = info.id;
              window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ id: info.id, fileName: info.fileName }));
              doneAtStart.current = info.donePages.length;
            },
            onPage: applyPage,
            onSource: (sent, total) => setSource({ sent, total }),
          },
        });
        await finish(result);
      } catch (caught) {
        await closePdf();
        setPhase("error");
        setMessage(caught instanceof PdfOpenError ? caught.message : "แปลงไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
      } finally {
        if (input.current) input.current.value = "";
      }
    },
    [api, applyPage, closePdf, finish, openPdfFile],
  );

  async function cancel() {
    controller.current?.abort();
    const id = sessionId.current;
    await closePdf();
    window.sessionStorage.removeItem(STORAGE_KEY);
    setPending(null);
    setPhase("idle");
    setPages([]);
    setMessage(undefined);
    setCancelled(true);
    if (id) await api.cancel(id).catch(() => undefined);
  }

  const total = pages.length;
  const converted = pages.filter((state) => state !== "pending" && state !== "rendering").length;
  const uploaded = pages.filter((state) => state === "done").length;
  const inputId = id;
  const noteId = `${inputId}-note`;
  const errorId = `${inputId}-error`;
  const busy = phase === "running";

  return (
    <div className={styles.image}>
      <div className={styles.imageHeader}>
        <label htmlFor={inputId} className={styles.imageLabel}>
          {field.required ? `${field.label} (ต้องกรอก)` : field.label}
        </label>
        <span className={styles.mediaCountPill}>{value ? "แนบไฟล์แล้ว" : "PDF สูงสุด 1,000 หน้า"}</span>
      </div>
      <p id={noteId} className={styles.note}>
        {field.hint}
      </p>

      {value && !busy ? (
        <div className={styles.pdfDone}>
          <Banner tone="success">
            <span>มีไฟล์ PDF แนบกับหนังสือนี้แล้ว</span>
          </Banner>
          {coverThumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- ภาพตัวอย่างจากเส้นทางที่ตรวจสิทธิ์ ไม่ผ่าน next/image
            <img className={styles.imagePreview} src={`/app/site/media/${coverThumb}`} alt="หน้าแรกของหนังสือที่อัปโหลดแล้ว" />
          ) : null}
          <div className={styles.actions}>
            <a className={styles.pdfLink} href={`/app/site/book-uploads/${value}/source`} download>
              <Download size={18} strokeWidth={2} aria-hidden="true" />
              ดาวน์โหลดต้นฉบับ PDF (เจ้าหน้าที่เท่านั้น)
            </a>
            <Button variant="secondary" icon={Trash2} disabled={disabled} onClick={() => onChange("")}>
              เอาไฟล์ออก
            </Button>
          </div>
        </div>
      ) : null}

      {pending && !busy ? (
        <Banner tone="warning">
          มีงานอัปโหลดค้างอยู่: {pending.fileName} ({pending.done}/{pending.total} หน้า) กรุณาเลือกไฟล์เดิมอีกครั้งเพื่ออัปโหลดต่อ ระบบจะข้ามหน้าที่ส่งไปแล้ว
        </Banner>
      ) : null}

      <div className={styles.fileDropBox}>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept="application/pdf,.pdf"
          className={styles.fileInput}
          aria-describedby={error ? `${errorId} ${noteId}` : noteId}
          aria-invalid={error ? true : undefined}
          disabled={disabled || busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void run(file);
          }}
        />
      </div>

      {busy ? (
        <div className={styles.progressGroup} role="group" aria-label="ความคืบหน้าการอัปโหลดหนังสือ">
          <div className={styles.progressRow}>
            <label htmlFor={`${inputId}-convert`}>
              แปลงหน้า {converted}/{total}
            </label>
            <progress id={`${inputId}-convert`} className={styles.progressBar} max={Math.max(total, 1)} value={converted} />
          </div>
          <div className={styles.progressRow}>
            <label htmlFor={`${inputId}-upload`}>
              อัปโหลดหน้า {uploaded}/{total}
            </label>
            <progress id={`${inputId}-upload`} className={styles.progressBar} max={Math.max(total, 1)} value={uploaded} />
          </div>
          <div className={styles.progressRow}>
            <label htmlFor={`${inputId}-source`}>
              อัปโหลดไฟล์ต้นฉบับ {mb(source.sent)}/{mb(source.total)} MB
            </label>
            <progress id={`${inputId}-source`} className={styles.progressBar} max={Math.max(source.total, 1)} value={source.sent} />
          </div>
          <p role="status" aria-live="polite" className={styles.note}>
            กรุณาอย่าปิดหน้านี้จนกว่าจะเสร็จ {eta ? `· ${eta}` : ""}
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" icon={X} onClick={() => void cancel()}>
              ยกเลิกการอัปโหลด
            </Button>
          </div>
          <p className={styles.note}>การยกเลิกจะลบหน้าและไฟล์ต้นฉบับที่ส่งไปแล้ว</p>
        </div>
      ) : null}

      {phase === "failed" || phase === "error" ? (
        <div className={styles.progressGroup}>
          <Banner tone="error">{message}</Banner>
          {failed.length > 0 ? <p className={styles.note}>หน้าที่ล้มเหลว: {failed.join(", ")}</p> : null}
          <div className={styles.actions}>
            <Button
              icon={RotateCcw}
              onClick={() => {
                if (fileRef.current) void run(fileRef.current);
              }}
            >
              {phase === "failed" ? "ลองหน้าที่ล้มเหลวอีกครั้ง" : "ลองอีกครั้ง"}
            </Button>
            <Button variant="secondary" icon={X} onClick={() => void cancel()}>
              ยกเลิกและล้างงานนี้
            </Button>
          </div>
        </div>
      ) : null}

      {cancelled ? <p role="status" className={styles.note}>ยกเลิกแล้ว ล้างหน้าที่ส่งไปแล้วเรียบร้อย</p> : null}
      {error ? (
        <p id={errorId} role="alert" className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
