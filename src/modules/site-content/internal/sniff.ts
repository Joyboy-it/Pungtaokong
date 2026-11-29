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
