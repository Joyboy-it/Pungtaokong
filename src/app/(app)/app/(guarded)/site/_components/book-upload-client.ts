import {
  MAX_BOOK_SOURCE_BYTES,
  MAX_CONSECUTIVE_TIMEOUTS,
  SOURCE_CHUNK_BYTES,
  hasPdfEof,
  hasPdfHeader,
} from "@/modules/site-content/book-rules";

// ขั้นตอนอัปโหลดหนังสือฝั่งเบราว์เซอร์ (ADR 0015): ไม่รู้จัก PDF.js หรือ React จึงทดสอบได้ด้วยตัวจำลอง
// แปลงและอัปโหลดทีละหน้า (ในหน่วยความจำมีภาพของหนึ่งหน้าเท่านั้น) ต่อจากหน้าที่ค้างได้ ลองใหม่เฉพาะหน้าที่ล้มเหลว

export type UploadInfo = {
  id: string;
  status: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  sourceBytesReceived: number;
  donePages: number[];
  resumed: boolean;
};

export type CreateInput = {
  fileName: string;
  fileSize: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  fingerprint: string;
};

export class UploadApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UploadApiError";
  }
}

export interface BookUploadApi {
  createOrResume(input: CreateInput, signal: AbortSignal): Promise<UploadInfo>;
  getState(id: string, signal: AbortSignal): Promise<UploadInfo>;
  uploadPage(id: string, pageNo: number, full: Blob, thumb: Blob, signal: AbortSignal): Promise<{ thumbMediaId: string }>;
  uploadChunk(id: string, offset: number, chunk: Blob, signal: AbortSignal): Promise<UploadInfo>;
  finish(id: string, signal: AbortSignal): Promise<UploadInfo>;
  cancel(id: string): Promise<void>;
}

export type RenderedPage = { full: Blob; thumb: Blob };

/** ผู้เรียกหน้า PDF ทีละหน้า (ตัวจริงใช้ PDF.js) ข้อผิดพลาดของหน้าหนึ่งไม่ทำให้หน้าอื่นหยุด */
export interface PdfPageSource {
  pageCount: number;
  /** ขนาดภาพหน้าแรก (พิกเซล) หลังย่อเหลือด้านยาว 1600 */
  firstPage: { width: number; height: number };
  render(pageNo: number, signal: AbortSignal): Promise<RenderedPage>;
  close(): Promise<void>;
}

export class PageTimeoutError extends Error {
  constructor() {
    super("แปลงหน้านี้นานเกินกำหนด");
    this.name = "PageTimeoutError";
  }
}

export type PageState = "pending" | "rendering" | "uploading" | "done" | "failed";

export type PipelineEvents = {
  onSession(info: UploadInfo): void;
  onPage(pageNo: number, state: PageState, message?: string, thumbMediaId?: string): void;
  onSource(sent: number, total: number): void;
};

export type PipelineResult =
  | { ok: true; upload: UploadInfo }
  | { ok: false; reason: "failed-pages" | "cancelled" | "error"; message: string; failedPages: number[]; uploadId?: string };

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const FATAL_CODES = new Set(["STORAGE_FULL", "STORAGE_NOT_CONFIGURED", "FORBIDDEN", "UNAUTHENTICATED", "NOT_FOUND", "INVALID_STATE"]);

/** ข้อผิดพลาดชั่วคราว (เน็ตหลุด หรือเซิร์ฟเวอร์ผิดพลาดชั่วคราว) ลองซ้ำได้ */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof UploadApiError)) return false;
  return error.status === 0 || (error.status >= 500 && error.status !== 507 && error.code !== "STORAGE_NOT_CONFIGURED");
}

function isFatal(error: unknown): boolean {
  return error instanceof UploadApiError && FATAL_CODES.has(error.code);
}

async function retry<T>(work: () => Promise<T>, signal: AbortSignal, sleep: (ms: number) => Promise<void>): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await work();
    } catch (error) {
      attempt += 1;
      if (signal.aborted || !isTransient(error) || attempt >= 3) throw error;
      await sleep(1000 * 2 ** (attempt - 1));
    }
  }
}

const messageOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ");

export type RunOptions = {
  file: File;
  pdf: PdfPageSource;
  api: BookUploadApi;
  fingerprint: string;
  signal: AbortSignal;
  events: PipelineEvents;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * อัปโหลดหนังสือหนึ่งเล่ม: สร้างหรือต่องานเดิม → ส่งหน้าที่ยังไม่เสร็จทีละหน้า และส่งต้นฉบับเป็นชิ้นพร้อมกัน → ปิดงาน
 * เรียกซ้ำด้วยไฟล์เดิมเพื่อลองหน้าที่ล้มเหลวหรือทำต่อหลังรีเฟรช หน้าที่เสร็จแล้วไม่ถูกส่งซ้ำ
 */
export async function runBookUpload(o: RunOptions): Promise<PipelineResult> {
  const { file, pdf, api, events } = o;
  const sleep = o.sleep ?? sleepFor;
  // ยกเลิกจากภายนอก หรือเมื่อแทร็กใดแทร็กหนึ่งพังถาวร ให้อีกแทร็กหยุดด้วย
  const inner = new AbortController();
  const stop = () => inner.abort();
  if (o.signal.aborted) inner.abort();
  else o.signal.addEventListener("abort", stop, { once: true });
  const signal = inner.signal;

  const failedPages: number[] = [];
  let fatal: unknown = null;
  let session: UploadInfo | null = null;

  try {
    session = await retry(
      () =>
        api.createOrResume(
          {
            fileName: file.name,
            fileSize: file.size,
            pageCount: pdf.pageCount,
            pageWidth: pdf.firstPage.width,
            pageHeight: pdf.firstPage.height,
            fingerprint: o.fingerprint,
          },
          signal,
        ),
      signal,
      sleep,
    );
    events.onSession(session);
    const current = session;
    const done = new Set(current.donePages);
    for (const pageNo of done) events.onPage(pageNo, "done");

    const pagesTrack = async () => {
      let timeouts = 0;
      for (let pageNo = 1; pageNo <= pdf.pageCount; pageNo += 1) {
        if (signal.aborted) return;
        if (done.has(pageNo)) continue;
        events.onPage(pageNo, "rendering");
        let rendered: RenderedPage | null = null;
        try {
          rendered = await pdf.render(pageNo, signal);
          timeouts = 0;
        } catch (error) {
          if (signal.aborted) return;
          failedPages.push(pageNo);
          events.onPage(pageNo, "failed", messageOf(error));
          timeouts = error instanceof PageTimeoutError ? timeouts + 1 : 0;
          if (timeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
            fatal = new Error("แปลงหน้าไม่ทันหลายหน้าติดกัน ไฟล์นี้อาจมีปัญหา กรุณาลองไฟล์อื่นหรือบันทึก PDF ใหม่");
            inner.abort();
            return;
          }
          continue;
        }
        events.onPage(pageNo, "uploading");
        try {
          const { full, thumb } = rendered;
          const result = await retry(() => api.uploadPage(current.id, pageNo, full, thumb, signal), signal, sleep);
          events.onPage(pageNo, "done", undefined, result.thumbMediaId);
        } catch (error) {
          if (signal.aborted) return;
          if (isFatal(error)) {
            fatal = error;
            inner.abort();
            return;
          }
          failedPages.push(pageNo);
          events.onPage(pageNo, "failed", messageOf(error));
        } finally {
          // ปล่อยภาพของหน้านี้ทันที ไม่เก็บไว้ถึงหน้าถัดไป
          rendered = null;
        }
      }
    };

    const sourceTrack = async () => {
      let offset = current.sourceBytesReceived;
      let mismatches = 0;
      events.onSource(offset, file.size);
      while (offset < file.size && !signal.aborted) {
        const end = Math.min(offset + SOURCE_CHUNK_BYTES, file.size);
        try {
          const state = await retry(() => api.uploadChunk(current.id, offset, file.slice(offset, end), signal), signal, sleep);
          offset = state.sourceBytesReceived;
        } catch (error) {
          if (signal.aborted) return;
          if (error instanceof UploadApiError && error.code === "OFFSET_MISMATCH" && mismatches < 3) {
            mismatches += 1;
            offset = (await api.getState(current.id, signal)).sourceBytesReceived;
            continue;
          }
          // ต้นฉบับส่งไม่ได้ถือเป็นความผิดพลาดถาวร ต้องส่งให้ครบก่อนปิดงาน
          fatal = error;
          inner.abort();
          return;
        }
        events.onSource(offset, file.size);
      }
    };

    await Promise.all([pagesTrack(), sourceTrack()]);

    if (o.signal.aborted) return { ok: false, reason: "cancelled", message: "ยกเลิกการอัปโหลดแล้ว", failedPages, uploadId: current.id };
    if (fatal) return { ok: false, reason: "error", message: messageOf(fatal), failedPages, uploadId: current.id };
    if (failedPages.length > 0) {
      return {
        ok: false,
        reason: "failed-pages",
        message: `แปลงหรืออัปโหลดไม่สำเร็จ ${failedPages.length} หน้า กดลองหน้าที่ล้มเหลวอีกครั้ง (หน้าที่สำเร็จแล้วไม่ต้องส่งใหม่)`,
        failedPages: [...failedPages].sort((a, b) => a - b),
        uploadId: current.id,
      };
    }
    const finished = await retry(() => api.finish(current.id, o.signal), o.signal, sleep);
    return { ok: true, upload: finished };
  } catch (error) {
    if (o.signal.aborted) return { ok: false, reason: "cancelled", message: "ยกเลิกการอัปโหลดแล้ว", failedPages, ...(session ? { uploadId: session.id } : {}) };
    return { ok: false, reason: "error", message: messageOf(error), failedPages, ...(session ? { uploadId: session.id } : {}) };
  } finally {
    o.signal.removeEventListener("abort", stop);
  }
}

// ---------------------------------------------------------------------------
// ตรวจไฟล์ก่อนเริ่ม และลายนิ้วมือ

const MB = 1024 * 1024;

/** ตรวจไฟล์ที่เลือกก่อนเปิดด้วย PDF.js: ขนาด และหัวไฟล์/ท้ายไฟล์ PDF (ไม่ดูแค่นามสกุล) คืนข้อความไทยถ้าใช้ไม่ได้ */
export async function precheckFile(file: File): Promise<string | null> {
  if (file.size === 0) return "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่";
  if (file.size > MAX_BOOK_SOURCE_BYTES) return "ไฟล์ใหญ่เกิน 1 GB กรุณาลดขนาดไฟล์ก่อน";
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 1024)).arrayBuffer());
  if (!hasPdfHeader(head)) return "ไฟล์นี้ไม่ใช่ PDF ที่ถูกต้อง กรุณาเลือกไฟล์ PDF";
  if (!hasPdfEof(tail)) return "ไฟล์ PDF นี้ไม่สมบูรณ์หรือเสียหาย (ไม่พบส่วนท้ายของไฟล์) กรุณาบันทึก PDF ใหม่แล้วลองอีกครั้ง";
  return null;
}

/** ลายนิ้วมือ: ขนาด:เวลาแก้ไฟล์:SHA-256 ของ 1 MB แรกและ 1 MB ท้าย:จำนวนหน้า ใช้จับคู่เมื่อเลือกไฟล์เดิมซ้ำหลังรีเฟรช */
export async function computeFingerprint(file: File, pageCount: number): Promise<string> {
  const head = file.slice(0, MB);
  const tail = file.size > MB ? file.slice(Math.max(MB, file.size - MB)) : new Blob();
  const digest = await crypto.subtle.digest("SHA-256", await new Blob([head, tail]).arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${file.size}:${file.lastModified}:${hex}:${pageCount}`;
}

// ---------------------------------------------------------------------------
// ตัวเรียกเซิร์ฟเวอร์จริง

const BASE = "/app/site/book-uploads";

async function call<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new UploadApiError("เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง", "NETWORK", 0);
  }
  let body: { ok: boolean; code?: string; message?: string } & Record<string, unknown>;
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new UploadApiError("ระบบตอบกลับไม่ถูกต้อง กรุณาลองอีกครั้ง", "BAD_RESPONSE", response.status || 500);
  }
  if (!response.ok || !body.ok) {
    throw new UploadApiError(body.message ?? "ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง", body.code ?? "UNKNOWN", response.status);
  }
  return body as unknown as T;
}

export const httpBookUploadApi: BookUploadApi = {
  async createOrResume(input, signal) {
    const result = await call<{ upload: UploadInfo }>(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    return result.upload;
  },
  async getState(id, signal) {
    return (await call<{ upload: UploadInfo }>(`${BASE}/${id}`, { signal })).upload;
  },
  async uploadPage(id, pageNo, full, thumb, signal) {
    const body = new FormData();
    body.append("full", full, `page-${pageNo}.webp`);
    body.append("thumb", thumb, `page-${pageNo}-thumb.webp`);
    const result = await call<{ page: { thumbMediaId: string } }>(`${BASE}/${id}/pages/${pageNo}`, { method: "POST", body, signal });
    return { thumbMediaId: result.page.thumbMediaId };
  },
  async uploadChunk(id, offset, chunk, signal) {
    return (await call<{ upload: UploadInfo }>(`${BASE}/${id}/source?offset=${offset}`, { method: "PUT", body: chunk, signal })).upload;
  },
  async finish(id, signal) {
    return (await call<{ upload: UploadInfo }>(`${BASE}/${id}/finish`, { method: "POST", signal })).upload;
  },
  async cancel(id) {
    await call(`${BASE}/${id}/cancel`, { method: "POST" });
  },
};
