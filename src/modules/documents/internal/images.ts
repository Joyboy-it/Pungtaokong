import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { DocumentError } from "./errors";
import { sniffMime } from "./sniff";
import { assertStorageConfigured, newStorageKey, readStored, writeStored } from "./storage";
import { MAX_DOCUMENT_BYTES } from "./store";

export type StoredImage = { key: string; mime: "image/jpeg" | "image/png" };

/** ด้านยาวของรูปที่หน้าจอโหลด ครอบรูปในตาราง กล่องแก้ไข และปุ่มขายที่ความหนาแน่นจอสูง */
const DISPLAY_EDGE = 480;

const thumbKey = (key: string): string => `${key}.thumb`;

/** ย่อเป็น JPEG ด้านยาวไม่เกิน 480 และไม่ขยายรูปที่เล็กกว่านั้น ถอดรหัสไม่ได้ให้คืน null (ไฟล์ต้นฉบับยังเก็บได้) */
async function displayCopy(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const out = await sharp(bytes, { failOn: "error" })
      .rotate()
      .resize({ width: DISPLAY_EDGE, height: DISPLAY_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toBuffer();
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

/** เก็บรูป JPEG/PNG ลงที่เก็บไฟล์ ตรวจชนิดจากเนื้อไฟล์ ไม่มีแถวในตารางเอกสาร ผู้เรียกเป็นคนจำ key */
export async function store(bytes: Uint8Array): Promise<StoredImage> {
  if (bytes.byteLength === 0) throw new DocumentError("EMPTY", "The file is empty");
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new DocumentError("TOO_LARGE", "The file is larger than 10 MB");
  const mime = sniffMime(bytes);
  if (mime !== "image/jpeg" && mime !== "image/png") throw new DocumentError("INVALID_TYPE", "Only JPEG and PNG images are accepted");
  assertStorageConfigured();

  const display = await displayCopy(bytes);
  const key = newStorageKey(randomUUID());
  await writeStored(key, bytes);
  if (display) await writeStored(thumbKey(key), display);
  return { key, mime };
}

export async function read(key: string): Promise<Uint8Array> {
  return readStored(key);
}

/** รูปที่หน้าจอใช้: สำเนาย่อถ้ามี ไม่มีจึงส่งไฟล์ต้นฉบับ (รูปที่เก็บไว้ก่อนมีสำเนาย่อ) */
export async function readDisplay(key: string): Promise<{ mime: "image/jpeg" | "image/png"; bytes: Uint8Array }> {
  try {
    return { mime: "image/jpeg", bytes: await readStored(thumbKey(key)) };
  } catch (error) {
    if (!(error instanceof DocumentError) || error.code !== "NOT_FOUND") throw error;
  }
  const bytes = await readStored(key);
  const mime = sniffMime(bytes);
  if (mime !== "image/jpeg" && mime !== "image/png") throw new DocumentError("NOT_FOUND", "The stored file is missing");
  return { mime, bytes };
}
