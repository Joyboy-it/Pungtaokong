import { describe, expect, it, vi } from "vitest";
import { FINGERPRINT_PATTERN } from "@/modules/site-content/book-rules";
import {
  PageTimeoutError,
  UploadApiError,
  computeFingerprint,
  precheckFile,
  runBookUpload,
} from "@/app/(app)/app/(guarded)/site/_components/book-upload-client";
import type {
  BookUploadApi,
  PdfPageSource,
  UploadInfo,
} from "@/app/(app)/app/(guarded)/site/_components/book-upload-client";

const pdfFile = (body = "%PDF-1.7\nhello\n%%EOF\n") => new File([body], "book.pdf", { type: "application/pdf", lastModified: 1_700_000_000_000 });

describe("precheckFile", () => {
  it("accepts a file with a PDF header and %%EOF", async () => {
    expect(await precheckFile(pdfFile())).toBeNull();
  });

  it("rejects a non-PDF even if the name ends in .pdf", async () => {
    expect(await precheckFile(pdfFile("MZ not a pdf"))).toMatch(/ไม่ใช่ PDF/);
  });

  it("rejects a truncated PDF with no %%EOF", async () => {
    expect(await precheckFile(pdfFile("%PDF-1.7\n1 0 obj"))).toMatch(/ไม่สมบูรณ์หรือเสียหาย/);
  });

  it("rejects an empty file", async () => {
    expect(await precheckFile(pdfFile(""))).toMatch(/ว่างเปล่า/);
  });
});

describe("computeFingerprint", () => {
  it("matches the server pattern and changes with the page count", async () => {
    const a = await computeFingerprint(pdfFile(), 12);
    const b = await computeFingerprint(pdfFile(), 13);
    expect(a).toMatch(FINGERPRINT_PATTERN);
    expect(a).not.toBe(b);
  });
});

/** เซิร์ฟเวอร์จำลองในหน่วยความจำ จำหน้าที่ได้รับแล้ว */
function fakeApi(over: Partial<BookUploadApi> = {}) {
  const done = new Set<number>();
  let received = 0;
  const info = (pageCount: number, resumed: boolean): UploadInfo => ({
    id: "11111111-1111-4111-8111-111111111111",
    status: "uploading",
    fileName: "book.pdf",
    fileSize: 100,
    pageCount,
    pageWidth: 100,
    pageHeight: 150,
    sourceBytesReceived: received,
    donePages: [...done].sort((a, b) => a - b),
    resumed,
  });
  let pageCount = 0;
  let created = false;
  const api: BookUploadApi = {
    createOrResume: vi.fn(async (input) => {
      pageCount = input.pageCount;
      const resumed = created;
      created = true;
      return info(pageCount, resumed);
    }),
    getState: vi.fn(async () => info(pageCount, true)),
    uploadPage: vi.fn(async (_id, pageNo) => {
      done.add(pageNo);
      return { thumbMediaId: `thumb-${pageNo}` };
    }),
    uploadChunk: vi.fn(async (_id, offset, chunk) => {
      received = offset + chunk.size;
      return info(pageCount, true);
    }),
    finish: vi.fn(async () => ({ ...info(pageCount, true), status: "complete" })),
    cancel: vi.fn(async () => undefined),
    ...over,
  };
  return { api, done };
}

function fakePdf(pageCount: number, failures: Record<number, () => Error> = {}) {
  const rendered: number[] = [];
  const pdf: PdfPageSource = {
    pageCount,
    firstPage: { width: 100, height: 150 },
    render: vi.fn(async (pageNo) => {
      rendered.push(pageNo);
      const fail = failures[pageNo];
      if (fail) throw fail();
      return { full: new Blob(["f"]), thumb: new Blob(["t"]) };
    }),
    close: vi.fn(async () => undefined),
  };
  return { pdf, rendered };
}

const base = () => {
  const events = { onSession: vi.fn(), onPage: vi.fn(), onSource: vi.fn() };
  return { file: pdfFile("%PDF-1.7\n" + "x".repeat(80) + "\n%%EOF\n"), fingerprint: "fp", sleep: async () => undefined, events };
};

describe("runBookUpload", () => {
  it("renders and uploads every page in order, sends the source, then finishes", async () => {
    const { api } = fakeApi();
    const { pdf, rendered } = fakePdf(3);
    const result = await runBookUpload({ ...base(), pdf, api, signal: new AbortController().signal });
    expect(result.ok).toBe(true);
    expect(rendered).toEqual([1, 2, 3]);
    expect(api.uploadPage).toHaveBeenCalledTimes(3);
    expect(api.uploadChunk).toHaveBeenCalled();
    expect(api.finish).toHaveBeenCalledTimes(1);
  });

  it("keeps going after one page fails, reports it, and does not finish", async () => {
    const { api } = fakeApi();
    const { pdf } = fakePdf(3, { 2: () => new Error("render boom") });
    const result = await runBookUpload({ ...base(), pdf, api, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: false, reason: "failed-pages", failedPages: [2] });
    expect(api.uploadPage).toHaveBeenCalledTimes(2);
    expect(api.finish).not.toHaveBeenCalled();
  });

  it("retries only the failed pages on the second run and resumes the source offset", async () => {
    const { api } = fakeApi();
    const first = fakePdf(3, { 2: () => new Error("render boom") });
    await runBookUpload({ ...base(), pdf: first.pdf, api, signal: new AbortController().signal });

    const second = fakePdf(3);
    const result = await runBookUpload({ ...base(), pdf: second.pdf, api, signal: new AbortController().signal });
    expect(result.ok).toBe(true);
    expect(second.rendered).toEqual([2]);
    expect(api.uploadPage).toHaveBeenCalledTimes(3);
    // ต้นฉบับส่งครบแล้วในรอบแรก รอบสองไม่ส่งซ้ำ
    expect(api.uploadChunk).toHaveBeenCalledTimes(1);
  });

  it("stops after three consecutive page timeouts", async () => {
    const { api } = fakeApi();
    const { pdf, rendered } = fakePdf(10, {
      1: () => new PageTimeoutError(),
      2: () => new PageTimeoutError(),
      3: () => new PageTimeoutError(),
    });
    const result = await runBookUpload({ ...base(), pdf, api, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: false, reason: "error" });
    expect(rendered).toEqual([1, 2, 3]);
    expect(api.finish).not.toHaveBeenCalled();
  });

  it("retries transient upload errors with backoff and then succeeds", async () => {
    const sleep = vi.fn(async () => undefined);
    let calls = 0;
    const { api } = fakeApi({
      uploadPage: vi.fn(async () => {
        calls += 1;
        if (calls < 3) throw new UploadApiError("down", "NETWORK", 0);
        return { thumbMediaId: "t" };
      }),
    });
    const { pdf } = fakePdf(1);
    const result = await runBookUpload({ ...base(), sleep, pdf, api, signal: new AbortController().signal });
    expect(result.ok).toBe(true);
    expect(calls).toBe(3);
    expect(sleep.mock.calls.map((call) => (call as unknown as [number])[0])).toEqual([1000, 2000]);
  });

  it("stops everything when the server reports storage is full", async () => {
    const { api } = fakeApi({
      uploadPage: vi.fn(async () => {
        throw new UploadApiError("พื้นที่เก็บข้อมูลไม่พอ", "STORAGE_FULL", 507);
      }),
    });
    const { pdf, rendered } = fakePdf(5);
    const result = await runBookUpload({ ...base(), pdf, api, signal: new AbortController().signal });
    expect(result).toMatchObject({ ok: false, reason: "error", message: "พื้นที่เก็บข้อมูลไม่พอ" });
    expect(rendered).toEqual([1]);
  });

  it("returns cancelled and does not finish when aborted mid-way", async () => {
    const abort = new AbortController();
    const { api } = fakeApi({
      uploadPage: vi.fn(async (_id, pageNo) => {
        if (pageNo === 2) abort.abort();
        return { thumbMediaId: `t${pageNo}` };
      }),
    });
    const { pdf, rendered } = fakePdf(6);
    const result = await runBookUpload({ ...base(), pdf, api, signal: abort.signal });
    expect(result).toMatchObject({ ok: false, reason: "cancelled" });
    expect(rendered.length).toBeLessThan(6);
    expect(api.finish).not.toHaveBeenCalled();
  });
});
