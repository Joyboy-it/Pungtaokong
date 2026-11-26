export type DocumentMime = "image/jpeg" | "image/png" | "application/pdf";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const JPEG = [0xff, 0xd8, 0xff];

const startsWith = (bytes: Uint8Array, signature: number[]) =>
  bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);

/** ชนิดไฟล์จากเนื้อไฟล์ (ไม่เชื่อนามสกุลหรือ content-type ที่ผู้ใช้ส่งมา) */
export function sniffMime(bytes: Uint8Array): DocumentMime | null {
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, PDF)) return "application/pdf";
  return null;
}
