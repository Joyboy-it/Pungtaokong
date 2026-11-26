import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DocumentError } from "./errors";

function storageRoot(): string {
  const dir = process.env.DOCUMENT_STORAGE_DIR?.trim();
  if (!dir) {
    throw new DocumentError("STORAGE_NOT_CONFIGURED", "DOCUMENT_STORAGE_DIR is not set");
  }
  return path.resolve(dir);
}

/** คีย์ที่เก็บจริงเป็น UUID ไม่มีส่วนใดมาจากผู้ใช้ แบ่งโฟลเดอร์ย่อยด้วย 2 ตัวแรก */
export function newStorageKey(id: string): string {
  return `${id.slice(0, 2)}/${id}`;
}

function resolveInside(root: string, key: string): string {
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(root + path.sep)) {
    throw new DocumentError("NOT_FOUND", "Storage key points outside the storage directory");
  }
  return resolved;
}

/** ตรวจว่าตั้งโฟลเดอร์เก็บแล้ว (เรียกก่อนทำงานอื่นที่ต้องใช้) */
export function assertStorageConfigured(): void {
  storageRoot();
}

export async function writeStored(key: string, bytes: Uint8Array): Promise<void> {
  const root = storageRoot();
  const target = resolveInside(root, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: "wx" });
}

export async function readStored(key: string): Promise<Uint8Array> {
  const target = resolveInside(storageRoot(), key);
  try {
    return await readFile(target);
  } catch {
    throw new DocumentError("NOT_FOUND", "The stored file is missing");
  }
}
