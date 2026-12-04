export type MediaMime = "image/jpeg" | "image/png" | "image/webp";

/** ชนิดภาพจากเนื้อไฟล์ (ไม่เชื่อนามสกุลหรือ content-type ที่ผู้ใช้ส่งมา) */
export function sniffImage(bytes: Uint8Array): MediaMime | null {
  const is = (offset: number, signature: number[]) =>
    bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);
  if (is(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (is(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // RIFF....WEBP
  if (is(0, [0x52, 0x49, 0x46, 0x46]) && is(8, [0x57, 0x45, 0x42, 0x50])) return "image/webp";
  return null;
}

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

/** หัวไฟล์ PDF: %PDF-1.x หรือ %PDF-2.x ภายใน 1024 ไบต์แรก (ผู้อ่าน PDF ยอมให้มีขยะนำหน้าได้ถึงขนาดนี้) */
export function hasPdfHeader(head: Uint8Array): boolean {
  return /%PDF-[12]\.\d/.test(latin1(head.subarray(0, 1024)));
}

/** ท้ายไฟล์ PDF: %%EOF ภายใน 1024 ไบต์สุดท้าย */
export function hasPdfEof(tail: Uint8Array): boolean {
  return latin1(tail.subarray(Math.max(0, tail.length - 1024))).includes("%%EOF");
}

/** เป็น PDF จริงจากเนื้อไฟล์ ไม่เชื่อนามสกุล: ต้องมีทั้งหัวไฟล์และ %%EOF */
export function sniffPdf(head: Uint8Array, tail: Uint8Array): boolean {
  return hasPdfHeader(head) && hasPdfEof(tail);
}
