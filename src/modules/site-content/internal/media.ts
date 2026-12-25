import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { SiteContentError } from "./errors";
import { extractAboutMediaIds } from "../about";
import { preparePublicImage, preparePublicThumb } from "./prepare-image";
import { readStoredSetting } from "./parse";
import { sniffImage } from "./sniff";
import type { MediaMime } from "./sniff";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
export function storageRoot(): string {
  const dir = process.env.SITE_MEDIA_DIR?.trim();
  if (!dir) throw new SiteContentError("STORAGE_NOT_CONFIGURED", "SITE_MEDIA_DIR is not set");
  return path.resolve(dir);
}

export function resolveInside(root: string, key: string): string {
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(root + path.sep)) throw new SiteContentError("NOT_FOUND", "Storage key points outside the media directory");
  return resolved;
}

/** ชื่อที่ผู้ใช้ตั้ง เก็บเป็นข้อความอย่างเดียว: ตัดส่วน path อักขระควบคุม และจำกัดความยาว */
function cleanName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const stripped = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const name = Array.from(stripped).slice(0, 200).join("");
  return name.length > 0 ? name : "image";
}

export async function uploadMedia(
  tx: Tx,
  actor: Actor,
  file: { name: string; bytes: Uint8Array },
): Promise<{ id: string }> {
  if (!can(actor, "content.manage")) throw new SiteContentError("FORBIDDEN", "Missing permission content.manage");
  const { bytes } = file;
  if (bytes.byteLength === 0) throw new SiteContentError("EMPTY", "The file is empty");
  if (bytes.byteLength > MAX_MEDIA_BYTES) throw new SiteContentError("TOO_LARGE", "The image is larger than 5 MB");
  const sniffed = sniffImage(bytes);
  if (!sniffed) throw new SiteContentError("INVALID_TYPE", "Only JPEG, PNG and WebP images are accepted");
  const prepared = await preparePublicImage(bytes);
  const root = storageRoot();

  const id = randomUUID();
  const storageKey = `${id.slice(0, 2)}/${id}`;
  const sha256 = createHash("sha256").update(prepared.bytes).digest("hex");
  const fileName = cleanName(file.name);

  // เขียนไฟล์ก่อนแถว ถ้าธุรกรรมย้อนกลับจะเหลือไฟล์กำพร้า (ยอมรับ ไม่มีแถวอ้างถึงจึงไม่เปิดสาธารณะ)
  const target = resolveInside(root, storageKey);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, prepared.bytes, { flag: "wx" });
  await tx.siteMedia.create({
    data: { id, fileName, mime: prepared.mime, size: prepared.bytes.byteLength, sha256, storageKey, uploadedBy: actor.id },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "site_media",
    entityId: id,
    action: "upload",
    after: { fileName, mime: prepared.mime, size: prepared.bytes.byteLength, sha256 },
  });
  return { id };
}

export type MediaFile = { mime: MediaMime; fileName: string; bytes: Uint8Array };

async function readFileOf(row: { mime: string; fileName: string; storageKey: string }): Promise<MediaFile> {
  try {
    const bytes = await readFile(resolveInside(storageRoot(), row.storageKey));
    return { mime: row.mime as MediaMime, fileName: row.fileName, bytes };
  } catch (error) {
    if (error instanceof SiteContentError) throw error;
    throw new SiteContentError("NOT_FOUND", "The stored image is missing");
  }
}

/** สำหรับเจ้าหน้าที่ที่มีสิทธิ์เนื้อหา: เปิดภาพใดก็ได้ รวมภาพของฉบับร่าง */
export async function readMediaForStaff(actor: Actor, id: string): Promise<MediaFile> {
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    throw new SiteContentError("FORBIDDEN", "Missing content permission");
  }
  const row = await prisma.siteMedia.findUnique({ where: { id } });
  if (!row) throw new SiteContentError("NOT_FOUND", "Image not found");
  return readFileOf(row);
}

/** ภาพจะเปิดสาธารณะได้เมื่อมีเนื้อหาที่เผยแพร่แล้วอ้างถึง (หรือเป็นภาพในค่าตั้งที่เผยแพร่แล้ว) */
async function isReferencedByPublished(id: string): Promise<boolean> {
  const published = { status: "published" } as const;
  const refs = await Promise.all([
    prisma.siteProject.findFirst({
      where: { ...published, OR: [{ coverMediaId: id }, { galleryMediaIds: { has: id } }] },
      select: { id: true },
    }),
    prisma.siteNews.findFirst({
      where: { ...published, OR: [{ coverMediaId: id }, { galleryMediaIds: { has: id } }] },
      select: { id: true },
    }),
    // อัลบั้มกิจกรรม: เปิดเฉพาะภาพปกและภาพ/ภาพปกวิดีโอที่อยู่ในฉบับที่เผยแพร่แล้ว (ADR 0019)
    prisma.siteAlbum.findFirst({
      where: { ...published, OR: [{ coverMediaId: id }, { mediaIds: { has: id } }] },
      select: { id: true },
    }),
    // สินค้า: เปิดเฉพาะภาพปกและอัลบั้มของสินค้าที่เผยแพร่แล้ว
    prisma.siteProduct.findFirst({
      where: { ...published, OR: [{ coverMediaId: id }, { galleryMediaIds: { has: id } }] },
      select: { id: true },
    }),
    prisma.siteSponsor.findFirst({ where: { ...published, logoMediaId: id }, select: { id: true } }),
    // หน้าหนังสือ: อ่านเฉพาะคอลัมน์ของฉบับที่แสดงอยู่ ฉบับแก้ไข งานอัปโหลดที่ยังไม่ผูก และหนังสือเลิกแสดงจึงไม่เปิดสาธารณะ (ADR 0015)
    prisma.siteBook.findFirst({
      where: { ...published, OR: [{ pageMediaIds: { has: id } }, { thumbMediaIds: { has: id } }] },
      select: { id: true },
    }),
  ]);
  if (refs.some((ref) => ref !== null)) return true;
  const [hero, identity, homeBand, about] = await Promise.all([
    prisma.siteSetting.findUnique({ where: { key: "hero" }, select: { value: true } }),
    prisma.siteSetting.findUnique({ where: { key: "identity" }, select: { value: true } }),
    prisma.siteSetting.findUnique({ where: { key: "homeBand" }, select: { value: true } }),
    prisma.siteSetting.findUnique({ where: { key: "about" }, select: { value: true } }),
  ]);
  const aboutValue = readStoredSetting("about", about?.value);
  return (
    readStoredSetting("hero", hero?.value)?.imageMediaId === id ||
    readStoredSetting("identity", identity?.value)?.logoMediaId === id ||
    readStoredSetting("homeBand", homeBand?.value)?.imageMediaId === id ||
    extractAboutMediaIds(aboutValue).includes(id)
  );
}

async function readThumbOf(row: { mime: string; fileName: string; storageKey: string }): Promise<MediaFile> {
  const root = storageRoot();
  const thumbTarget = resolveInside(root, `${row.storageKey}.w600`);
  try {
    const cached = await readFile(thumbTarget);
    return { mime: "image/webp", fileName: row.fileName, bytes: cached };
  } catch {
    // ยังไม่มีไฟล์ย่อแคชบนดิสก์ — สร้างจากไฟล์หลักแล้วบันทึกไว้ใช้ซ้ำ
  }
  const full = await readFileOf(row);
  try {
    const bytes = await preparePublicThumb(full.bytes);
    await writeFile(thumbTarget, bytes, { flag: "wx" }).catch((err: NodeJS.ErrnoException) => {
      if (err?.code !== "EEXIST") {
        // ยอมให้ส่งภาพย่อที่สร้างได้แม้เขียนแคชไม่ได้ (เช่น ดิสก์อ่านอย่างเดียว)
      }
    });
    return { mime: "image/webp", fileName: row.fileName, bytes };
  } catch {
    return full;
  }
}

/** สำหรับผู้เข้าชมทั่วไป: คืนเฉพาะภาพที่ใช้ในเนื้อหาที่เผยแพร่แล้ว นอกนั้นถือว่าไม่พบ */
export async function readPublishedMedia(id: string, options?: { thumb?: boolean }): Promise<MediaFile> {
  const row = await prisma.siteMedia.findUnique({ where: { id } });
  if (!row || !(await isReferencedByPublished(id))) throw new SiteContentError("NOT_FOUND", "Image not found");
  return options?.thumb ? readThumbOf(row) : readFileOf(row);
}
