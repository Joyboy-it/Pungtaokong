// โครงสร้างและตัวตรวจรายการภาพและวิดีโอในอัลบั้มกิจกรรม (ADR 0019)
// ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฟอร์มฝั่งผู้ใช้

import { z } from "zod";
import { SiteContentError } from "./internal/errors";
import { isYouTubeVideoId, parseYouTubeUrl, youtubeWatchUrl } from "./youtube";

export const ALBUM_ITEM_LIMIT = 100;
export const ALBUM_CAPTION_MAX = 300;
export const ALBUM_ALT_MAX = 200;
export const ALBUM_DURATION_MAX = 20;

export type AlbumImageItem = {
  id: string;
  kind: "image";
  mediaId: string;
  caption: string;
  alt: string;
  featured: boolean;
};

export type AlbumVideoItem = {
  id: string;
  kind: "video";
  youtubeId: string;
  youtubeUrl: string;
  posterMediaId: string | null;
  caption: string;
  duration: string;
  featured: boolean;
};

export type AlbumItem = AlbumImageItem | AlbumVideoItem;

const uuid = z.string().uuid();
const itemIdSchema = z
  .string()
  .trim()
  .min(1, "รหัสรายการในอัลบั้มไม่ถูกต้อง")
  .max(64, "รหัสรายการในอัลบั้มยาวเกินกำหนด");

const durationSchema = z
  .string()
  .trim()
  .max(ALBUM_DURATION_MAX, `ความยาววิดีโอยาวเกิน ${ALBUM_DURATION_MAX} ตัวอักษร`)
  .refine((value) => value === "" || /^\d{1,2}:\d{2}(:\d{2})?$/.test(value), "ความยาววิดีโอต้องอยู่ในรูป นาที:วินาที เช่น 02:30");

const imageItemSchema = z.object({
  id: itemIdSchema,
  kind: z.literal("image"),
  mediaId: z.string().trim().refine((value) => uuid.safeParse(value).success, "รหัสภาพในอัลบั้มไม่ถูกต้อง กรุณาอัปโหลดใหม่"),
  caption: z.string().trim().max(ALBUM_CAPTION_MAX, `คำบรรยายภาพยาวเกิน ${ALBUM_CAPTION_MAX} ตัวอักษร`).default(""),
  alt: z.string().trim().max(ALBUM_ALT_MAX, `คำอธิบายภาพยาวเกิน ${ALBUM_ALT_MAX} ตัวอักษร`).default(""),
  featured: z.boolean().default(false),
});

const videoItemSchema = z
  .object({
    id: itemIdSchema,
    kind: z.literal("video"),
    youtubeUrl: z.string().trim().min(1, "กรุณากรอกลิงก์วิดีโอ YouTube").max(300, "ลิงก์วิดีโอ YouTube ยาวเกิน 300 ตัวอักษร"),
    posterMediaId: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((value, ctx): string | null => {
        if (!value) return null;
        if (!uuid.safeParse(value).success) {
          ctx.addIssue({ code: "custom", message: "ภาพปกวิดีโอไม่ถูกต้อง กรุณาอัปโหลดใหม่" });
          return z.NEVER;
        }
        return value;
      }),
    caption: z.string().trim().max(ALBUM_CAPTION_MAX, `คำบรรยายวิดีโอยาวเกิน ${ALBUM_CAPTION_MAX} ตัวอักษร`).default(""),
    duration: durationSchema.default(""),
    featured: z.boolean().default(false),
  })
  .transform((value, ctx): AlbumVideoItem => {
    const parsed = parseYouTubeUrl(value.youtubeUrl);
    if (!parsed) {
      ctx.addIssue({ code: "custom", message: "ลิงก์วิดีโอต้องเป็นลิงก์ YouTube ที่ขึ้นต้นด้วย https:// (เช่น youtube.com/watch?v=... หรือ youtu.be/...)" });
      return z.NEVER;
    }
    return {
      id: value.id,
      kind: "video",
      youtubeId: parsed.id,
      youtubeUrl: parsed.watchUrl,
      posterMediaId: value.posterMediaId,
      caption: value.caption,
      duration: value.duration,
      featured: value.featured,
    };
  });

/** แปลงข้อความ JSON จากฟอร์มเป็นรายการสื่อที่ผ่านการตรวจสอบแล้ว */
export function parseAlbumItemsJson(raw: string): AlbumItem[] {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "[]") return [];
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    throw new SiteContentError("INVALID_INPUT", "ข้อมูลรายการภาพและวิดีโอไม่ถูกต้อง กรุณาลองบันทึกใหม่");
  }
  if (!Array.isArray(parsedJson)) {
    throw new SiteContentError("INVALID_INPUT", "ข้อมูลรายการภาพและวิดีโอไม่ถูกต้อง กรุณาลองบันทึกใหม่");
  }
  if (parsedJson.length > ALBUM_ITEM_LIMIT) {
    throw new SiteContentError("INVALID_INPUT", `อัลบั้มกิจกรรมมีได้ไม่เกิน ${ALBUM_ITEM_LIMIT} รายการ`);
  }
  const seen = new Set<string>();
  return parsedJson.map((entry, index): AlbumItem => {
    const kind = entry && typeof entry === "object" ? (entry as Record<string, unknown>).kind : undefined;
    const schema = kind === "image" ? imageItemSchema : kind === "video" ? videoItemSchema : null;
    if (!schema) {
      throw new SiteContentError("INVALID_INPUT", "ประเภทรายการในอัลบั้มต้องเป็นภาพหรือวิดีโอเท่านั้น");
    }
    const result = schema.safeParse(entry);
    if (!result.success) {
      throw new SiteContentError("INVALID_INPUT", result.error.issues[0]?.message ?? "รายการภาพและวิดีโอไม่ถูกต้อง");
    }
    const id = seen.has(result.data.id) ? `${result.data.id}-${index}` : result.data.id;
    seen.add(id);
    return { ...result.data, id };
  });
}

/** อ่านรายการสื่อจากคอลัมน์ JSON ของฐานข้อมูลอย่างปลอดภัย (ไม่โยน error เมื่อเจอข้อมูลเก่า) */
export function readStoredAlbumItems(raw: unknown): AlbumItem[] {
  if (!Array.isArray(raw)) return [];
  const items: AlbumItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "string" && obj.id.trim().length > 0 ? obj.id.trim() : `item-${i + 1}`;
    const caption = typeof obj.caption === "string" ? obj.caption.trim() : "";
    const featured = obj.featured === true;
    if (obj.kind === "image" && typeof obj.mediaId === "string" && uuid.safeParse(obj.mediaId).success) {
      items.push({
        id,
        kind: "image",
        mediaId: obj.mediaId,
        caption,
        alt: typeof obj.alt === "string" ? obj.alt.trim() : "",
        featured,
      });
    } else if (obj.kind === "video") {
      const youtubeId =
        typeof obj.youtubeId === "string" && isYouTubeVideoId(obj.youtubeId)
          ? obj.youtubeId
          : typeof obj.youtubeUrl === "string"
            ? (parseYouTubeUrl(obj.youtubeUrl)?.id ?? null)
            : null;
      if (!youtubeId) continue;
      const posterMediaId = typeof obj.posterMediaId === "string" && uuid.safeParse(obj.posterMediaId).success ? obj.posterMediaId : null;
      items.push({
        id,
        kind: "video",
        youtubeId,
        youtubeUrl: youtubeWatchUrl(youtubeId),
        posterMediaId,
        caption,
        duration: typeof obj.duration === "string" ? obj.duration.trim() : "",
        featured,
      });
    }
  }
  return items;
}

/** รหัสภาพทั้งหมดที่รายการในอัลบั้ม (และภาพปก) อ้างถึง แบบไม่ซ้ำ */
export function extractAlbumMediaIds(coverMediaId: string | null, items: readonly AlbumItem[]): string[] {
  const ids = new Set<string>();
  if (coverMediaId) ids.add(coverMediaId);
  for (const item of items) {
    if (item.kind === "image") ids.add(item.mediaId);
    else if (item.posterMediaId) ids.add(item.posterMediaId);
  }
  return Array.from(ids);
}

/** ภาพที่สามารถตั้งเป็นปกอัลบั้มได้ (ภาพถ่ายหรือภาพปกวิดีโอในอัลบั้ม) */
export function albumSelectableMediaIds(items: readonly AlbumItem[]): string[] {
  const ids: string[] = [];
  for (const item of items) {
    if (item.kind === "image") ids.push(item.mediaId);
    else if (item.posterMediaId) ids.push(item.posterMediaId);
  }
  return ids;
}

/** เลือกภาพปกอัลบั้ม: ถ้าไม่ระบุใช้ภาพแรกในอัลบั้ม ถ้าระบุต้องอยู่ในอัลบั้ม */
export function resolveAlbumCoverMediaId(coverMediaId: string | null, items: readonly AlbumItem[]): string | null {
  const selectable = albumSelectableMediaIds(items);
  if (selectable.length === 0) return null;
  if (!coverMediaId) return selectable[0] ?? null;
  if (!selectable.includes(coverMediaId)) {
    throw new SiteContentError("INVALID_INPUT", "ภาพปกอัลบั้มต้องเป็นภาพหรือภาพปกวิดีโอที่อยู่ในอัลบั้มนี้");
  }
  return coverMediaId;
}

export function countAlbumMedia(items: readonly AlbumItem[]): { photoCount: number; videoCount: number } {
  let photoCount = 0;
  let videoCount = 0;
  for (const item of items) {
    if (item.kind === "image") photoCount += 1;
    else videoCount += 1;
  }
  return { photoCount, videoCount };
}
