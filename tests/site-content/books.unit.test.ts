import { describe, expect, it } from "vitest";
import {
  MAX_BOOK_PAGES,
  MAX_BOOK_SOURCE_BYTES,
  STORAGE_RESERVE_BYTES,
  checkChunk,
  hasEnoughSpace,
  isPurgeable,
  requiredFreeBytes,
  uploadInputSchema,
} from "@/modules/site-content/book-rules";
import { KIND_SPECS } from "@/modules/site-content/kinds";
import { parseContent } from "@/modules/site-content/internal/parse";
import { hasPdfEof, hasPdfHeader, sniffPdf } from "@/modules/site-content/internal/sniff";

const bytes = (text: string) => new TextEncoder().encode(text);
const UUID = "3f0c1a52-8d4b-4e0a-9b1f-6c2d7e8a9b10";
const FINGERPRINT = `1048576:1764700000000:${"a".repeat(64)}:12`;
const VALID_UPLOAD = { fileName: "วารสาร.pdf", fileSize: 20_000_000, pageCount: 40, pageWidth: 1131, pageHeight: 1600, fingerprint: FINGERPRINT };

describe("sniffPdf", () => {
  it("accepts a real PDF header and %%EOF trailer", () => {
    expect(sniffPdf(bytes("%PDF-1.7\n%âãÏÓ\n1 0 obj"), bytes("trailer\nstartxref\n116\n%%EOF\n"))).toBe(true);
    expect(sniffPdf(bytes("%PDF-2.0\n"), bytes("%%EOF"))).toBe(true);
  });

  it("rejects plain text that is only named .pdf", () => {
    expect(sniffPdf(bytes("hello world, I am not a pdf"), bytes("the end"))).toBe(false);
    expect(hasPdfHeader(bytes("PK\u0003\u0004 zip"))).toBe(false);
  });

  it("rejects a PDF whose trailer is missing (truncated upload)", () => {
    expect(hasPdfHeader(bytes("%PDF-1.4\n"))).toBe(true);
    expect(sniffPdf(bytes("%PDF-1.4\n"), bytes("1 0 obj\nendobj\n"))).toBe(false);
  });

  it("looks for the header only in the first 1024 bytes and for %%EOF only in the last 1024", () => {
    expect(hasPdfHeader(bytes(`${"x".repeat(1100)}%PDF-1.4`))).toBe(false);
    expect(hasPdfEof(bytes(`%%EOF${"x".repeat(1100)}`))).toBe(false);
  });

  it("rejects an unknown PDF version", () => {
    expect(hasPdfHeader(bytes("%PDF-9.9"))).toBe(false);
  });
});

describe("uploadInputSchema", () => {
  it("accepts a normal book", () => {
    expect(uploadInputSchema.safeParse(VALID_UPLOAD).success).toBe(true);
  });

  it("limits the page count to 1-1000", () => {
    for (const pageCount of [0, -1, MAX_BOOK_PAGES + 1, 1.5, Number.NaN]) {
      expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, pageCount }).success, String(pageCount)).toBe(false);
    }
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, pageCount: MAX_BOOK_PAGES }).success).toBe(true);
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, pageCount: "40" }).success).toBe(false);
  });

  it("limits the source size to 1 GB", () => {
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, fileSize: MAX_BOOK_SOURCE_BYTES }).success).toBe(true);
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, fileSize: MAX_BOOK_SOURCE_BYTES + 1 }).success).toBe(false);
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, fileSize: 0 }).success).toBe(false);
  });

  it("rejects a malformed fingerprint and an empty file name", () => {
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, fingerprint: "abc" }).success).toBe(false);
    expect(uploadInputSchema.safeParse({ ...VALID_UPLOAD, fileName: "  " }).success).toBe(false);
  });
});

describe("free space rule", () => {
  it("needs the source, the page images and a 2 GB reserve", () => {
    expect(requiredFreeBytes(100, 10)).toBe(100 + 10 * 500 * 1024 + STORAGE_RESERVE_BYTES);
  });

  it("compares free space with the requirement", () => {
    const need = requiredFreeBytes(660_000_000, 200);
    expect(hasEnoughSpace(need, need)).toBe(true);
    expect(hasEnoughSpace(need - 1, need)).toBe(false);
    expect(hasEnoughSpace(Number.NaN, need)).toBe(false);
  });
});

describe("checkChunk", () => {
  it("appends the chunk that continues from the received bytes", () => {
    expect(checkChunk(0, 100, 0, 40)).toBe("append");
    expect(checkChunk(40, 100, 40, 60)).toBe("append");
  });

  it("answers a chunk that was already received as a duplicate", () => {
    expect(checkChunk(40, 100, 0, 40)).toBe("duplicate");
  });

  it("rejects a chunk that skips ahead or has a bad offset", () => {
    expect(checkChunk(40, 100, 50, 10)).toBe("mismatch");
    expect(checkChunk(40, 100, -1, 10)).toBe("mismatch");
    expect(checkChunk(40, 100, 40.5, 10)).toBe("mismatch");
    expect(checkChunk(40, 100, 40, 0)).toBe("mismatch");
  });

  it("rejects data past the declared file size", () => {
    expect(checkChunk(90, 100, 90, 11)).toBe("overflow");
  });
});

describe("isPurgeable", () => {
  const now = new Date("2026-12-31T00:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const session = (over: Partial<Parameters<typeof isPurgeable>[0]>) => ({ status: "uploading", updatedAt: now, completedAt: null, attachedAt: null, ...over });

  it("never purges a session that a book still references", () => {
    expect(isPurgeable(session({ status: "cancelled" }), now, true)).toBe(false);
  });

  it("purges a cancelled session straight away", () => {
    expect(isPurgeable(session({ status: "cancelled" }), now, false)).toBe(true);
  });

  it("purges an upload with no activity for more than 7 days", () => {
    expect(isPurgeable(session({ updatedAt: daysAgo(6) }), now, false)).toBe(false);
    expect(isPurgeable(session({ updatedAt: daysAgo(8) }), now, false)).toBe(true);
  });

  it("purges a finished upload that was never attached after 30 days", () => {
    const done = { status: "complete", updatedAt: daysAgo(40), completedAt: daysAgo(29) };
    expect(isPurgeable(session(done), now, false)).toBe(false);
    expect(isPurgeable(session({ ...done, completedAt: daysAgo(31) }), now, false)).toBe(true);
  });

  it("keeps a replaced (once attached) session for 90 days", () => {
    const replaced = { status: "complete", completedAt: daysAgo(200), attachedAt: daysAgo(150) };
    expect(isPurgeable(session({ ...replaced, updatedAt: daysAgo(89) }), now, false)).toBe(false);
    expect(isPurgeable(session({ ...replaced, updatedAt: daysAgo(91) }), now, false)).toBe(true);
  });

  it("leaves purged sessions alone", () => {
    expect(isPurgeable(session({ status: "purged", updatedAt: daysAgo(400) }), now, false)).toBe(false);
  });
});

describe("books content", () => {
  const BOOK = { title: "วารสารประจำปี", issueDate: "2026-11-01", uploadId: UUID };

  it("has a PDF field in its spec", () => {
    expect(KIND_SPECS.books.fields.find((field) => field.name === "uploadId")?.type).toBe("pdfPages");
  });

  it("accepts a book and keeps the upload id (pages are resolved from the session later)", () => {
    const data = parseContent("books", BOOK);
    expect(data).toMatchObject({ title: "วารสารประจำปี", uploadId: UUID, sortOrder: 0, summary: "" });
    expect((data.issueDate as Date).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });

  it("rejects a missing or malformed upload id", () => {
    for (const uploadId of ["", "not-a-uuid", "../../etc/passwd"]) {
      expect(() => parseContent("books", { ...BOOK, uploadId }), uploadId).toThrowError(expect.objectContaining({ code: "INVALID_INPUT", message: expect.stringMatching(/PDF/) }));
    }
  });

  it("requires a title and an issue date", () => {
    expect(() => parseContent("books", { ...BOOK, title: " " })).toThrowError(/ชื่อหนังสือ/);
    expect(() => parseContent("books", { ...BOOK, issueDate: "2026-02-31" })).toThrowError(/วันที่ออกเล่ม/);
  });
});
