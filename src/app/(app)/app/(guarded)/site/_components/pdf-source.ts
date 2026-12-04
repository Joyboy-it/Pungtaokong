import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  MAX_BOOK_PAGES,
  MAX_PAGE_POINTS,
  PAGE_FULL_EDGE,
  PAGE_THUMB_EDGE,
  PAGE_TIMEOUT_MS,
} from "@/modules/site-content/book-rules";
import { PageTimeoutError } from "./book-upload-client";
import type { PdfPageSource, RenderedPage } from "./book-upload-client";

// ตัวเปิดและแปลง PDF ด้วย PDF.js (โหลดเฉพาะเมื่อแอดมินเลือกไฟล์) ไม่โหลดทั้งไฟล์เข้าหน่วยความจำ: PDF.js ขอเฉพาะช่วงไบต์ที่ต้องใช้จาก File
// การแยกวิเคราะห์ PDF ทำใน Web Worker ของ PDF.js เอง ส่วนการวาดหนึ่งหน้าลงผืนผ้าใบทำบนเธรดหลักทีละหน้า แล้วปล่อยทันที

export type PdfOpenFailure = "password" | "invalid" | "unreadable" | "too-many-pages" | "no-pages" | "bad-page-size" | "unsupported";

export class PdfOpenError extends Error {
  constructor(
    readonly kind: PdfOpenFailure,
    message: string,
  ) {
    super(message);
    this.name = "PdfOpenError";
  }
}

const MESSAGES: Record<PdfOpenFailure, string> = {
  password: "ไฟล์นี้มีรหัสผ่าน กรุณาปลดรหัสก่อนอัปโหลด (ระบบไม่รับรหัสผ่าน เพราะต้นฉบับที่ล็อกไว้จะประมวลผลซ้ำไม่ได้)",
  invalid: "ไฟล์ไม่ใช่ PDF ที่ถูกต้องหรือไฟล์เสียหาย กรุณาบันทึก PDF ใหม่แล้วลองอีกครั้ง",
  unreadable: "อ่านไฟล์ไม่สำเร็จ กรุณาเลือกไฟล์ใหม่",
  "too-many-pages": `หนังสือมีเกิน ${MAX_BOOK_PAGES.toLocaleString("en-US")} หน้า กรุณาแบ่งเป็นหลายเล่ม`,
  "no-pages": "ไม่พบหน้าในไฟล์ PDF นี้",
  "bad-page-size": "ขนาดหน้าของ PDF ผิดปกติ กรุณาบันทึก PDF ใหม่แล้วลองอีกครั้ง",
  unsupported: "เบราว์เซอร์นี้ไม่รองรับการแปลง PDF กรุณาใช้ Chrome หรือ Edge รุ่นล่าสุด",
};

const open = (kind: PdfOpenFailure) => new PdfOpenError(kind, MESSAGES[kind]);

/** จัดประเภทข้อผิดพลาดของ PDF.js เป็นข้อความที่ผู้ใช้เข้าใจ */
export function classifyPdfError(error: unknown): PdfOpenError {
  if (error instanceof PdfOpenError) return error;
  const name = error instanceof Error ? error.name : "";
  if (name === "PasswordException") return open("password");
  if (name === "InvalidPDFException" || name === "FormatError") return open("invalid");
  return open("unreadable");
}

/** ขนาดภาพหน้าเต็มที่ได้ (ด้านยาว = PAGE_FULL_EDGE) จากขนาดหน้าเป็น pt คืน null ถ้าผิดปกติ */
export function fitPage(widthPt: number, heightPt: number, edge: number): { width: number; height: number } | null {
  if (!(widthPt > 0) || !(heightPt > 0) || widthPt > MAX_PAGE_POINTS || heightPt > MAX_PAGE_POINTS) return null;
  const scale = edge / Math.max(widthPt, heightPt);
  return { width: Math.max(1, Math.round(widthPt * scale)), height: Math.max(1, Math.round(heightPt * scale)) };
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function newCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function toBlob(canvas: AnyCanvas, type: string, quality: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => (blob ? resolve(blob) : reject(new Error("แปลงภาพไม่สำเร็จ"))), type, quality);
  });
}

const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;

/**
 * เข้ารหัสเป็น WebP ถ้าเบราว์เซอร์ทำไม่ได้ (เช่น Safari คืน PNG) ถอยไปใช้ JPEG ซึ่งเซิร์ฟเวอร์รับเหมือนกัน
 * ถ้าไฟล์ใหญ่เกิน 4.5 MB ลดคุณภาพลงทีละขั้น
 */
async function encode(canvas: AnyCanvas, qualities: number[]): Promise<Blob> {
  let type = "image/webp";
  for (const quality of qualities) {
    let blob = await toBlob(canvas, type, quality);
    if (blob.type !== type) {
      type = "image/jpeg";
      blob = await toBlob(canvas, type, Math.min(0.85, quality + 0.03));
    }
    if (blob.size <= MAX_IMAGE_BYTES) return blob;
  }
  throw new Error("หน้านี้มีรายละเอียดมากจนภาพใหญ่เกิน 5 MB แม้ลดคุณภาพแล้ว");
}

function release(canvas: AnyCanvas | null) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * เปิดไฟล์ PDF ที่แอดมินเลือก แล้วตรวจจำนวนหน้ากับขนาดหน้าแรก
 * ตั้งค่าแบบปลอดภัย: ไม่ใช้ XFA ไม่รัน script (PDF.js รุ่นนี้ไม่ใช้ eval จึงไม่มีช่องโหว่ CVE-2024-4367) และจำกัดพื้นที่ภาพต่อหน้า
 */
export async function openPdf(file: File): Promise<PdfPageSource> {
  if (typeof Worker === "undefined") throw open("unsupported");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

  class FileRange extends pdfjs.PDFDataRangeTransport {
    requestDataRange(begin: number, end: number) {
      void file
        .slice(begin, end)
        .arrayBuffer()
        .then((buffer) => this.onDataRange(begin, new Uint8Array(buffer)))
        .catch(() => this.onDataRange(begin, null));
    }
  }
  const initial = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  const task = pdfjs.getDocument({
    range: new FileRange(file.size, initial),
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
    cMapUrl: "/pdfjs/cmaps/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    maxImageSize: 16 * 1024 * 1024,
    verbosity: 0,
  });

  let pdf: PDFDocumentProxy;
  try {
    pdf = await new Promise<PDFDocumentProxy>((resolve, reject) => {
      // ไม่รับรหัสผ่าน: PDF.js ถามรหัสเมื่อไฟล์ถูกล็อก ให้ปฏิเสธทันที
      task.onPassword = () => reject(open("password"));
      task.promise.then(resolve, reject);
    });
  } catch (error) {
    void task.destroy().catch(() => undefined);
    throw classifyPdfError(error);
  }

  const close = async () => {
    await task.destroy().catch(() => undefined);
  };
  try {
    if (pdf.numPages < 1) throw open("no-pages");
    if (pdf.numPages > MAX_BOOK_PAGES) throw open("too-many-pages");
    const first = await pdf.getPage(1);
    const view = first.getViewport({ scale: 1 });
    const fit = fitPage(view.width, view.height, PAGE_FULL_EDGE);
    first.cleanup();
    if (!fit) throw open("bad-page-size");

    return {
      pageCount: pdf.numPages,
      firstPage: fit,
      close,
      async render(pageNo: number, signal: AbortSignal): Promise<RenderedPage> {
        const page = await pdf.getPage(pageNo);
        let canvas: AnyCanvas | null = null;
        let thumbCanvas: AnyCanvas | null = null;
        try {
          const base = page.getViewport({ scale: 1 });
          const size = fitPage(base.width, base.height, PAGE_FULL_EDGE);
          if (!size) throw new Error("ขนาดหน้านี้ผิดปกติ");
          const viewport = page.getViewport({ scale: size.width / base.width });
          canvas = newCanvas(size.width, size.height);
          const task = page.render({ canvas: canvas as HTMLCanvasElement, viewport, background: "#ffffff" });
          let timer: ReturnType<typeof setTimeout> | undefined;
          const onAbort = () => task.cancel();
          signal.addEventListener("abort", onAbort, { once: true });
          try {
            await Promise.race([
              task.promise,
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => {
                  // ปฏิเสธด้วยข้อผิดพลาดหมดเวลาก่อนสั่งยกเลิก เพราะ cancel() ทำให้ task.promise ปฏิเสธทันที
                  reject(new PageTimeoutError());
                  task.cancel();
                }, PAGE_TIMEOUT_MS);
              }),
            ]);
          } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", onAbort);
          }
          const full = await encode(canvas, [0.82, 0.7, 0.55]);

          const thumbSize = fitPage(size.width, size.height, PAGE_THUMB_EDGE) ?? { width: 1, height: 1 };
          thumbCanvas = newCanvas(thumbSize.width, thumbSize.height);
          const context = thumbCanvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
          if (!context) throw new Error("สร้างภาพย่อไม่สำเร็จ");
          context.drawImage(canvas, 0, 0, thumbSize.width, thumbSize.height);
          const thumb = await encode(thumbCanvas, [0.8]);
          return { full, thumb };
        } finally {
          // ปล่อยทรัพยากรของหน้านี้ทันที ก่อนไปหน้าถัดไป
          page.cleanup();
          release(canvas);
          release(thumbCanvas);
          // ไม่เรียก pdf.cleanup() ระหว่างแปลง: เอกสาร PDF.js เตือนห้ามเรียกขณะมีการวาด ดูข้อค้นพบใน ADR 0015
        }
      },
    };
  } catch (error) {
    await close();
    throw classifyPdfError(error);
  }
}
