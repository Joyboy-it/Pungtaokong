// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/(app)/app/(guarded)/site/_components/book-upload-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(app)/app/(guarded)/site/_components/book-upload-client")>()),
  // jsdom อ่านไบต์ของ Blob ไม่ได้ ส่วนการตรวจจริงมีการทดสอบแยกใน tests/site-content
  precheckFile: vi.fn(async () => null),
  computeFingerprint: vi.fn(async () => "1:1:" + "a".repeat(64) + ":2"),
}));

import { PdfPagesField } from "@/app/(app)/app/(guarded)/site/_components/PdfPagesField";
import type { BookUploadApi, PdfPageSource, UploadInfo } from "@/app/(app)/app/(guarded)/site/_components/book-upload-client";
import { PdfOpenError } from "@/app/(app)/app/(guarded)/site/_components/pdf-source";
import { KIND_SPECS } from "@/modules/site-content";

const FIELD = KIND_SPECS.books.fields.find((field) => field.type === "pdfPages")!;
const ID = "22222222-2222-4222-8222-222222222222";

const info = (over: Partial<UploadInfo> = {}): UploadInfo => ({
  id: ID,
  status: "uploading",
  fileName: "book.pdf",
  fileSize: 9,
  pageCount: 2,
  pageWidth: 100,
  pageHeight: 150,
  sourceBytesReceived: 0,
  donePages: [],
  resumed: false,
  ...over,
});

function makeApi(over: Partial<BookUploadApi> = {}): BookUploadApi {
  let received = 0;
  return {
    createOrResume: vi.fn(async () => info()),
    getState: vi.fn(async () => info()),
    uploadPage: vi.fn(async (_id, pageNo) => ({ thumbMediaId: `thumb-${pageNo}` })),
    uploadChunk: vi.fn(async (_id, offset, chunk) => {
      received = offset + chunk.size;
      return info({ sourceBytesReceived: received });
    }),
    finish: vi.fn(async () => info({ status: "complete" })),
    cancel: vi.fn(async () => undefined),
    ...over,
  };
}

function makePdf(failPage?: number): PdfPageSource {
  return {
    pageCount: 2,
    firstPage: { width: 100, height: 150 },
    render: vi.fn(async (pageNo) => {
      if (pageNo === failPage) throw new Error("render boom");
      return { full: new Blob(["f"]), thumb: new Blob(["t"]) };
    }),
    close: vi.fn(async () => undefined),
  };
}

const file = () => new File(["%PDF-1.7\n%%EOF"], "book.pdf", { type: "application/pdf" });

function setup(props: Partial<React.ComponentProps<typeof PdfPagesField>> = {}) {
  const onChange = vi.fn();
  const view = render(<PdfPagesField id="book-uploadId" field={FIELD} value="" onChange={onChange} disabled={false} {...props} />);
  return { onChange, ...view };
}

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

describe("PdfPagesField", () => {
  it("uploads the file and reports the upload id", async () => {
    const api = makeApi();
    const { onChange } = setup({ api, openPdfFile: async () => makePdf() });
    await userEvent.upload(screen.getByLabelText(/ไฟล์ PDF/), file());
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(ID));
    expect(api.finish).toHaveBeenCalled();
    expect(window.sessionStorage.getItem("site-book-upload")).toBeNull();
  });

  it.each([
    ["password", "ไฟล์นี้มีรหัสผ่าน"],
    ["invalid", "ไฟล์ไม่ใช่ PDF ที่ถูกต้องหรือไฟล์เสียหาย"],
    ["too-many-pages", "หนังสือมีเกิน 1,000 หน้า"],
  ] as const)("shows a clear notice and does not create a session when the PDF is %s", async (kind, text) => {
    const api = makeApi();
    const { onChange } = setup({
      api,
      openPdfFile: async () => {
        throw new PdfOpenError(kind, kind === "too-many-pages" ? "หนังสือมีเกิน 1,000 หน้า กรุณาแบ่งเป็นหลายเล่ม" : kind === "password" ? "ไฟล์นี้มีรหัสผ่าน กรุณาปลดรหัสก่อนอัปโหลด" : "ไฟล์ไม่ใช่ PDF ที่ถูกต้องหรือไฟล์เสียหาย");
      },
    });
    await userEvent.upload(screen.getByLabelText(/ไฟล์ PDF/), file());
    expect(await screen.findByText(new RegExp(text))).toBeTruthy();
    expect(api.createOrResume).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lists failed pages and retries only those pages", async () => {
    const api = makeApi();
    const openPdfFile = vi.fn().mockResolvedValueOnce(makePdf(2)).mockResolvedValueOnce(makePdf());
    const { onChange } = setup({ api, openPdfFile });
    await userEvent.upload(screen.getByLabelText(/ไฟล์ PDF/), file());
    expect(await screen.findByText(/หน้าที่ล้มเหลว: 2/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    // เซิร์ฟเวอร์จำลองจำหน้า 1 ไว้แล้ว: รอบสองต้องข้ามหน้านั้น
    (api.createOrResume as ReturnType<typeof vi.fn>).mockResolvedValue(info({ donePages: [1], resumed: true }));
    await userEvent.click(screen.getByRole("button", { name: "ลองหน้าที่ล้มเหลวอีกครั้ง" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(ID));
    const secondPdf = await openPdfFile.mock.results[1]!.value;
    expect((secondPdf as PdfPageSource).render).toHaveBeenCalledTimes(1);
    expect((secondPdf as PdfPageSource).render).toHaveBeenCalledWith(2, expect.anything());
  });

  it("offers to resume an unfinished upload after a refresh", async () => {
    window.sessionStorage.setItem("site-book-upload", JSON.stringify({ id: ID, fileName: "book.pdf" }));
    setup({ api: makeApi({ getState: vi.fn(async () => info({ donePages: [1] })) }) });
    expect(await screen.findByText(/มีงานอัปโหลดค้างอยู่: book\.pdf \(1\/2 หน้า\)/)).toBeTruthy();
  });

  it("forgets a stale unfinished upload that the server no longer has open", async () => {
    window.sessionStorage.setItem("site-book-upload", JSON.stringify({ id: ID, fileName: "book.pdf" }));
    setup({ api: makeApi({ getState: vi.fn(async () => info({ status: "cancelled" })) }) });
    await waitFor(() => expect(window.sessionStorage.getItem("site-book-upload")).toBeNull());
    expect(screen.queryByText(/มีงานอัปโหลดค้างอยู่/)).toBeNull();
  });

  it("cancels a running upload, tells the server, and clears the stored session", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const api = makeApi({
      uploadPage: vi.fn(async (_id, pageNo) => {
        await gate;
        return { thumbMediaId: `t${pageNo}` };
      }),
    });
    const { onChange } = setup({ api, openPdfFile: async () => makePdf() });
    await userEvent.upload(screen.getByLabelText(/ไฟล์ PDF/), file());
    await userEvent.click(await screen.findByRole("button", { name: "ยกเลิกการอัปโหลด" }));
    release();
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith(ID));
    expect(window.sessionStorage.getItem("site-book-upload")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(await screen.findByText(/ยกเลิกแล้ว/)).toBeTruthy();
  });

  it("shows the attached PDF with a staff download link and lets the editor remove it", async () => {
    const { onChange } = setup({ value: ID });
    const link = screen.getByRole("link", { name: /ดาวน์โหลดต้นฉบับ PDF/ });
    expect(link.getAttribute("href")).toBe(`/app/site/book-uploads/${ID}/source`);
    await userEvent.click(screen.getByRole("button", { name: "เอาไฟล์ออก" }));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("marks the input invalid and describes the error when required value is missing", () => {
    setup({ error: "กรุณากรอกไฟล์ PDF" });
    const input = screen.getByLabelText(/ไฟล์ PDF/);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain("กรุณากรอก");
  });
});
