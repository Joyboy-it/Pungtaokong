import { describe, expect, it } from "vitest";
import { sniffMime } from "@/modules/documents/internal/sniff";

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("sniffMime", () => {
  it("recognises JPEG, PNG and PDF by content", () => {
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(sniffMime(text("%PDF-1.7\n1 0 obj"))).toBe("application/pdf");
  });

  it("rejects plain text, truncated signatures and empty input", () => {
    expect(sniffMime(text("this is not a pdf"))).toBeNull();
    expect(sniffMime(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(sniffMime(text("%PDF"))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});
