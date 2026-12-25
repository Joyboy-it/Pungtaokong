import { z } from "zod";
import { coerceLegacyAbout, emptyAboutSetting } from "../about";
import type { AboutSetting } from "../about";
import { extractAlbumMediaIds, parseAlbumItemsJson, resolveAlbumCoverMediaId } from "../albums";
import { SiteContentError } from "./errors";
import { FACEBOOK_DEFAULTS, parseFacebookPageUrl } from "../facebook";
import { MAP_EMBED_DEFAULT, parseMapEmbedUrl } from "../map";
import { HERO_BUTTON_DEFAULTS, KIND_SPECS, LINK_DESTINATIONS, NOTICE_LINK_DEFAULT, SETTING_SPECS } from "../kinds";
import type { ContentKind, FieldSpec, LinkHref, SettingKey } from "../kinds";

/** ค่าจากฟอร์ม: ทุกช่องเป็นข้อความ ช่องที่ไม่ส่งมานับเป็นค่าว่าง */
export type FormValues = Record<string, string>;

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `กรุณากรอก${label}`)
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`);

const optionalNullable = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`)
    .transform((value) => (value === "" ? null : value));

const moneyField = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const cleaned = value.replace(/,/g, "");
      if (cleaned === "") {
        ctx.addIssue({ code: "custom", message: `กรุณากรอก${label}` });
        return z.NEVER;
      }
      const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(cleaned);
      if (!match) {
        ctx.addIssue({ code: "custom", message: `${label}ต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง` });
        return z.NEVER;
      }
      const intPart = match[1].replace(/^0+(?=\d)/, "");
      const fracPart = (match[2] ?? "").padEnd(2, "0");
      return `${intPart}.${fracPart}`;
    });

const intIn = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return 0;
      const n = Number(value);
      if (!/^-?\d+$/.test(value) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `${label}ต้องเป็นเลขจำนวนเต็มระหว่าง ${min} ถึง ${max}` });
        return z.NEVER;
      }
      return n;
    });

const mediaId = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return null;
      if (!z.string().uuid().safeParse(value).success) {
        ctx.addIssue({ code: "custom", message: `${label}ไม่ถูกต้อง กรุณาเลือกภาพใหม่` });
        return z.NEVER;
      }
      return value;
    });

export const GALLERY_LIMIT = 12;

const galleryIds = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return [] as string[];
      const ids = value.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
      if (ids.length > GALLERY_LIMIT) {
        ctx.addIssue({ code: "custom", message: `${label}มีได้ไม่เกิน ${GALLERY_LIMIT} ภาพ` });
        return z.NEVER;
      }
      if (ids.some((id) => !z.string().uuid().safeParse(id).success)) {
        ctx.addIssue({ code: "custom", message: `${label}ไม่ถูกต้อง กรุณาเลือกภาพใหม่` });
        return z.NEVER;
      }
      return ids;
    });

const checkbox = z
  .string()
  .trim()
  .transform((value) => value === "true" || value === "on");

const oneOf = (label: string, values: string[]) =>
  z
    .string()
    .trim()
    .refine((value) => values.includes(value), `กรุณาเลือก${label}`);

/** วันที่แบบ YYYY-MM-DD ตามเวลาไทย: "start" = 00:00 น. "end" = 23:59:59.999 น. */
const dateField = (label: string, edge: "start" | "end") =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return null;
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      const startUtc = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
      const valid =
        match && !Number.isNaN(startUtc) && new Date(startUtc).toISOString().slice(0, 10) === value;
      if (!valid) {
        ctx.addIssue({ code: "custom", message: `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      const dayStart = startUtc - BANGKOK_OFFSET_MS;
      return new Date(edge === "start" ? dayStart : dayStart + 24 * 60 * 60 * 1000 - 1);
    });

/** วันที่ล้วนสำหรับคอลัมน์ DATE (เก็บเป็นเที่ยงคืน UTC ของวันนั้น ไม่เลื่อนตามเขตเวลา) */
const plainDate = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      const at = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
      if (!match || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== value) {
        ctx.addIssue({ code: "custom", message: value === "" ? `กรุณากรอก${label}` : `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      return new Date(at);
    });

const urlField =
  (label: string) =>
  z
    .string()
    .trim()
    .max(300, `${label}ยาวเกิน 300 ตัวอักษร`)
    .transform((value, ctx) => {
      if (value === "") return null;
      let url: URL | null = null;
      try {
        url = new URL(value);
      } catch {
        url = null;
      }
      if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
        ctx.addIssue({ code: "custom", message: `${label}ต้องขึ้นต้นด้วย https:// หรือ http://` });
        return z.NEVER;
      }
      return value;
    });

/** รายการที่ผู้ใช้พิมพ์บรรทัดละหนึ่งรายการ ช่องคั่นด้วย | */
export function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function parts(line: string): string[] {
  return line.split("|").map((part) => part.trim());
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

function normalize(fields: FieldSpec[], values: FormValues): FormValues {
  return Object.fromEntries(fields.map((f) => [f.name, (values[f.name] ?? "").toString()]));
}

const isAlbumKind = (kind: ContentKind): boolean => kind === "projects" || kind === "news" || kind === "products";
const hasCoverField = (kind: ContentKind): boolean => isAlbumKind(kind) || kind === "albums";

/** ค่าฟอร์มของเนื้อหาเฉพาะช่องของประเภทนั้น ตัดช่องว่างหัวท้าย ใช้เก็บเป็นฉบับแก้ไขแล้วตรวจซ้ำด้วย `parseContent` ตอนเผยแพร่ */
export function normalizeContentValues(kind: ContentKind, values: FormValues): FormValues {
  const normalized = Object.fromEntries(Object.entries(normalize(KIND_SPECS[kind].fields, values)).map(([name, value]) => [name, value.trim()]));
  if (hasCoverField(kind)) normalized.coverMediaId = (values.coverMediaId ?? "").trim();
  return normalized;
}

function splitGallery(value: string): string[] {
  return value.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
}

/** เปิดฟอร์มรายการเก่า: ภาพปกที่ยังไม่อยู่ในอัลบั้มถูกนำไปไว้ภาพแรก และยังถูกเลือกเป็นภาพปก */
export function albumFormValues(values: FormValues): FormValues {
  const cover = (values.coverMediaId ?? "").trim();
  const ids = splitGallery(values.galleryMediaIds ?? "");
  if (cover && !ids.includes(cover)) ids.unshift(cover);
  const nextCover = cover && ids.includes(cover) ? cover : (ids[0] ?? "");
  return { ...values, galleryMediaIds: ids.join(","), coverMediaId: nextCover };
}

function schemaFor(kind: ContentKind) {
  switch (kind) {
    case "projects":
      return z
        .object({
          title: text("ชื่อโครงการ", 120),
          summary: text("สรุปสั้น", 300),
          body: text("รายละเอียด", 8000),
          progress: intIn("ความคืบหน้า", 0, 100),
          projectState: oneOf("สถานะโครงการ", ["ongoing", "done"]),
          featured: checkbox,
          coverMediaId: mediaId("ภาพปก"),
          galleryMediaIds: galleryIds("อัลบั้มภาพ"),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "news":
      return z
        .object({
          title: text("หัวข้อข่าว", 150),
          newsDate: plainDate("วันที่ของข่าว"),
          summary: text("สรุปสั้น", 300),
          body: text("เนื้อข่าว", 8000),
          coverMediaId: mediaId("ภาพปก"),
          galleryMediaIds: galleryIds("อัลบั้มภาพ"),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "albums":
      return z
        .object({
          title: text("ชื่อกิจกรรม / อัลบั้ม", 150),
          eventDate: plainDate("วันที่จัดกิจกรรม"),
          category: optionalNullable("หมวดกิจกรรม", 60),
          location: optionalNullable("สถานที่จัดกิจกรรม", 150),
          summary: optional("คำโปรยสั้น", 300),
          body: optional("เรื่องเล่าบรรยากาศกิจกรรม", 8000),
          featured: checkbox,
          coverMediaId: mediaId("ภาพปกอัลบั้ม"),
          items: z.string(),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "products":
      return z
        .object({
          title: text("ชื่อสินค้า", 150),
          sku: optionalNullable("รหัสสินค้า", 50),
          category: optionalNullable("หมวดหมู่", 60),
          price: moneyField("ราคา"),
          availability: oneOf("สถานะสินค้า", ["in_stock", "out_of_stock"]),
          isNew: checkbox,
          summary: optional("คำอธิบายสั้น", 300),
          body: optional("รายละเอียดสินค้า", 8000),
          coverMediaId: mediaId("ภาพปก"),
          galleryMediaIds: galleryIds("อัลบั้มภาพสินค้า"),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "testimonials":
      return z
        .object({
          quote: text("ข้อความ", 500),
          who: text("ผู้พูด", 100),
          consentNote: text("บันทึกความยินยอม", 300),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "sponsors":
      return z
        .object({
          name: text("ชื่อผู้สนับสนุน", 120),
          linkUrl: urlField("เว็บไซต์"),
          logoMediaId: mediaId("โลโก้"),
          showFrom: dateField("วันเริ่มแสดง", "start"),
          showUntil: dateField("วันสิ้นสุดการแสดง", "end"),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        .transform((v) => v as Record<string, unknown>);
    case "books":
      return z
        .object({
          title: text("ชื่อหนังสือ", 150),
          issueDate: plainDate("วันที่ออกเล่ม"),
          uploadId: z
            .string()
            .trim()
            .refine((value) => z.string().uuid().safeParse(value).success, "กรุณาอัปโหลดไฟล์ PDF ของหนังสือ"),
          sortOrder: intIn("ลำดับแสดง", -9999, 9999),
        })
        // คอลัมน์ summary ยังเป็น NOT NULL หนังสือไม่มีช่องสรุปแล้ว จึงเก็บค่าว่าง
        .transform((v) => ({ ...v, summary: "" }) as Record<string, unknown>);
  }
}

/** ตรวจค่าจากฟอร์มของเนื้อหา แล้วคืนข้อมูลพร้อมบันทึกลงตาราง (ไม่รวมคอลัมน์สถานะ) */
export function parseContent(kind: ContentKind, values: FormValues): Record<string, unknown> {
  const normalized = normalize(KIND_SPECS[kind].fields, values);
  if (hasCoverField(kind)) normalized.coverMediaId = (values.coverMediaId ?? "").trim();
  const result = schemaFor(kind).safeParse(normalized);
  if (!result.success) throw new SiteContentError("INVALID_INPUT", firstIssue(result.error));
  const data = result.data;
  if (isAlbumKind(kind)) {
    const ids = data.galleryMediaIds as string[];
    const cover = data.coverMediaId as string | null;
    if (ids.length === 0) data.coverMediaId = null;
    else if (!cover) data.coverMediaId = ids[0];
    else if (!ids.includes(cover)) throw new SiteContentError("INVALID_INPUT", "ภาพปกต้องเป็นภาพในอัลบั้ม");
  }
  if (kind === "albums") {
    const items = parseAlbumItemsJson(String(data.items ?? ""));
    const cover = resolveAlbumCoverMediaId(data.coverMediaId as string | null, items);
    data.items = items;
    data.coverMediaId = cover;
    data.mediaIds = extractAlbumMediaIds(cover, items);
  }
  const from = data.showFrom as Date | null | undefined;
  const until = data.showUntil as Date | null | undefined;
  if (from && until && from > until) {
    throw new SiteContentError("INVALID_INPUT", "วันสิ้นสุดการแสดงต้องไม่ก่อนวันเริ่มแสดง");
  }
  return data;
}

/** ชื่อคอลัมน์ภาพของแต่ละประเภท (ใช้ตรวจว่าภาพมีอยู่จริง) */
export const MEDIA_FIELDS: Record<ContentKind, string[]> = {
  projects: ["coverMediaId", "galleryMediaIds"],
  news: ["coverMediaId", "galleryMediaIds"],
  albums: ["coverMediaId", "mediaIds"],
  products: ["coverMediaId", "galleryMediaIds"],
  testimonials: [],
  sponsors: ["logoMediaId"],
  // ภาพของหนังสือมาจากงานอัปโหลดที่เสร็จแล้ว (ตรวจตอนแปลง uploadId เป็นรายการหน้า) ไม่ใช่ช่องภาพเดี่ยว
  books: [],
};

// ---------------------------------------------------------------------------
// ค่าตั้งของหน้าเว็บ

export type IdentitySetting = { name: string; tagline: string; logoMediaId: string | null };
export type NoticeSetting = {
  enabled: boolean;
  text: string;
  linkLabel: string;
  linkHref: LinkHref;
  /** วันสุดท้ายที่แสดงแถบ (YYYY-MM-DD ตามเวลาไทย) null = ไม่หมดอายุ */
  showUntil: string | null;
};
export type HomeBandSetting = { imageMediaId: string | null; imageAlt: string };
export type HeroSetting = {
  heading: string;
  lead: string;
  imageMediaId: string | null;
  imageAlt: string;
  primaryLabel: string;
};
export type FacebookSetting = { enabled: boolean; pageUrl: string; heading: string };
export type StatsSetting = { items: { value: string; unit: string; label: string }[] };
export type ContactSetting = { address: string; phone: string; email: string; hours: string; lineOa: string; mapUrl: string | null };
export type SocialSetting = { items: { label: string; href: string }[] };
export type { AboutSetting };
export type DonateSetting = { note: string; bankName: string; accountName: string; accountNo: string; promptPay: string };

export type SettingValues = {
  identity: IdentitySetting;
  notice: NoticeSetting;
  hero: HeroSetting;
  homeBand: HomeBandSetting;
  facebook: FacebookSetting;
  stats: StatsSetting;
  contact: ContactSetting;
  social: SocialSetting;
  about: AboutSetting;
  donate: DonateSetting;
};

const optional = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`);

/** ปลายทางลิงก์ต้องอยู่ในรายการหน้าที่เปิดแล้ว ค่าว่างใช้ค่าเริ่มต้น */
const destination = (label: string, fallback: LinkHref) =>
  z
    .string()
    .trim()
    .transform((value, ctx): LinkHref => {
      if (value === "") return fallback;
      const found = LINK_DESTINATIONS.find((item) => item.value === value);
      if (!found) {
        ctx.addIssue({ code: "custom", message: `กรุณาเลือก${label}จากรายการ` });
        return z.NEVER;
      }
      return found.value;
    });

/** วันที่ล้วนแบบ YYYY-MM-DD ที่เก็บเป็นข้อความ (ไม่ใช่ Date) ว่าง = ไม่กำหนด */
const dayText = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx): string | null => {
      if (value === "") return null;
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      const at = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
      if (!match || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== value) {
        ctx.addIssue({ code: "custom", message: `${label}ไม่ถูกต้อง` });
        return z.NEVER;
      }
      return value;
    });

/** ข้อความว่างใช้ข้อความเดิมของหน้าแรก */
const labelOr = (label: string, max: number, fallback: string) => optional(label, max).transform((value) => (value === "" ? fallback : value));

const settingSchemas = {
  identity: z.object({
    name: text("ชื่อมูลนิธิ", 120),
    tagline: optional("คำอธิบายสั้น", 200),
    logoMediaId: mediaId("โลโก้"),
  }),
  notice: z
    .object({
      enabled: checkbox,
      text: optional("ข้อความประกาศ", 200),
      linkLabel: optional("ข้อความลิงก์", 60),
      linkHref: destination("ปลายทางลิงก์", NOTICE_LINK_DEFAULT),
      showUntil: dayText("วันที่แสดงถึง"),
    })
    .superRefine((v, ctx) => {
      if (v.enabled && v.text === "") ctx.addIssue({ code: "custom", message: "กรุณากรอกข้อความประกาศ หรือเอาเครื่องหมายแสดงแถบออก" });
    }),
  hero: z
    .object({
      heading: text("หัวข้อใหญ่", 150),
      lead: text("ข้อความนำ", 400),
      imageMediaId: mediaId("ภาพ"),
      imageAlt: optional("คำอธิบายภาพ", 200),
      primaryLabel: labelOr("ข้อความปุ่มบริจาค", 40, HERO_BUTTON_DEFAULTS.primaryLabel),
    })
    .superRefine((v, ctx) => {
      if (v.imageMediaId && v.imageAlt === "") ctx.addIssue({ code: "custom", message: "กรุณากรอกคำอธิบายภาพ" });
    }),
  homeBand: z
    .object({
      imageMediaId: mediaId("ภาพพื้นหลัง"),
      imageAlt: optional("คำอธิบายภาพ", 200),
    })
    .superRefine((v, ctx) => {
      if (v.imageMediaId && v.imageAlt === "") ctx.addIssue({ code: "custom", message: "กรุณากรอกคำอธิบายภาพ" });
    }),
  facebook: z.object({
    enabled: checkbox,
    pageUrl: optional("ลิงก์เพจ Facebook", 300).transform((value, ctx): string => {
      if (value === "") return FACEBOOK_DEFAULTS.pageUrl;
      const page = parseFacebookPageUrl(value);
      if (!page) {
        ctx.addIssue({ code: "custom", message: "ลิงก์เพจต้องขึ้นต้นด้วย https:// ของ facebook.com" });
        return z.NEVER;
      }
      return page;
    }),
    heading: labelOr("หัวข้อ", 100, FACEBOOK_DEFAULTS.heading),
  }),
  stats: z.object({ lines: optional("รายการตัวเลข", 1000) }).transform((v, ctx) => {
    const items = splitLines(v.lines).map((line) => {
      const [value = "", unit = "", label = ""] = parts(line);
      return { value, unit, label };
    });
    if (items.length > 4) ctx.addIssue({ code: "custom", message: "ใส่ตัวเลขได้ไม่เกิน 4 รายการ" });
    if (items.some((i) => i.value === "" || i.label === "" || i.value.length > 20 || i.unit.length > 20 || i.label.length > 80)) {
      ctx.addIssue({ code: "custom", message: "แต่ละบรรทัดต้องมีตัวเลขและคำอธิบาย แบ่งด้วยเครื่องหมาย |" });
    }
    return { items };
  }),
  contact: z.object({
    address: optional("ที่อยู่", 300),
    phone: optional("โทรศัพท์", 50),
    email: optional("อีเมล", 120),
    hours: optional("เวลาทำการ", 120),
    lineOa: optional("LINE OA", 120),
    mapUrl: optional("ลิงก์แผนที่", 2000).transform((value, ctx): string | null => {
      if (value === "") return null;
      const embed = parseMapEmbedUrl(value);
      if (!embed) {
        ctx.addIssue({ code: "custom", message: "ลิงก์แผนที่ต้องเป็นโค้ดฝังของ Google Maps ที่ขึ้นต้นด้วย https://www.google.com/maps/embed" });
        return z.NEVER;
      }
      return embed;
    }),
  }),
  social: z.object({ lines: optional("รายการลิงก์", 1000) }).transform((v, ctx) => {
    const items = splitLines(v.lines).map((line) => {
      const [label = "", href = ""] = parts(line);
      return { label, href };
    });
    if (items.length > 6) ctx.addIssue({ code: "custom", message: "ใส่ลิงก์ได้ไม่เกิน 6 รายการ" });
    for (const item of items) {
      let ok = item.label !== "" && item.label.length <= 40;
      try {
        const url = new URL(item.href);
        ok = ok && (url.protocol === "https:" || url.protocol === "http:");
      } catch {
        ok = false;
      }
      if (!ok) {
        ctx.addIssue({ code: "custom", message: "แต่ละบรรทัดต้องเป็น ชื่อ | https://ที่อยู่ลิงก์" });
        break;
      }
    }
    return { items };
  }),
  about: z
    .object({
      history: optional("ประวัติ", 8000),
      vision: optional("วิสัยทัศน์", 1000),
      mission: optional("พันธกิจ", 4000),
      board: optional("คณะกรรมการ", 2000),
      team: optional("ทีมงาน", 2000),
      licenseMediaId: mediaId("ใบอนุญาตจัดตั้ง"),
      deedMediaId: mediaId("โฉนดที่ดิน"),
    })
    .transform((v): AboutSetting => {
      const coerced = coerceLegacyAbout({ ...v, mission: splitLines(v.mission) });
      return coerced ?? emptyAboutSetting();
    }),
  donate: z.object({
    note: optional("ข้อความแจ้งผู้บริจาค", 500),
    bankName: optional("ธนาคาร", 120),
    accountName: optional("ชื่อบัญชี", 120),
    accountNo: optional("เลขที่บัญชี", 60),
    promptPay: optional("พร้อมเพย์", 60),
  }),
} as const;

export function parseSetting<K extends SettingKey>(key: K, values: FormValues): SettingValues[K] {
  const result = settingSchemas[key].safeParse(normalize(SETTING_SPECS[key].fields, values));
  if (!result.success) throw new SiteContentError("INVALID_INPUT", firstIssue(result.error));
  return result.data as unknown as SettingValues[K];
}

/** ตรวจค่าที่เก็บไว้ในฐานข้อมูลก่อนนำไปแสดง ค่าที่รูปร่างผิดถือว่าไม่มี */
export function readStoredSetting<K extends SettingKey>(key: K, stored: unknown): SettingValues[K] | null {
  if (stored === null || typeof stored !== "object") return null;
  if (key === "about") return coerceLegacyAbout(stored) as SettingValues[K] | null;
  const form = settingToForm(key, stored);
  try {
    return parseSetting(key, form);
  } catch {
    return null;
  }
}

/** แปลงค่าที่เก็บไว้กลับเป็นค่าฟอร์ม */
export function settingToForm(key: SettingKey, stored: unknown): FormValues {
  const v = (stored ?? {}) as Record<string, unknown>;
  const str = (name: string) => (typeof v[name] === "string" ? (v[name] as string) : "");
  switch (key) {
    case "identity":
      return { name: str("name"), tagline: str("tagline"), logoMediaId: str("logoMediaId") };
    case "notice":
      return {
        enabled: v.enabled === true ? "true" : "",
        text: str("text"),
        linkLabel: str("linkLabel"),
        linkHref: str("linkHref"),
        showUntil: str("showUntil"),
      };
    case "hero":
      return {
        heading: str("heading"),
        lead: str("lead"),
        imageMediaId: str("imageMediaId"),
        imageAlt: str("imageAlt"),
        primaryLabel: str("primaryLabel"),
      };
    case "homeBand":
      return { imageMediaId: str("imageMediaId"), imageAlt: str("imageAlt") };
    case "facebook":
      return { enabled: v.enabled === true ? "true" : "", pageUrl: str("pageUrl"), heading: str("heading") };
    case "stats": {
      const items = Array.isArray(v.items) ? (v.items as Record<string, string>[]) : [];
      return { lines: items.map((i) => `${i.value ?? ""} | ${i.unit ?? ""} | ${i.label ?? ""}`).join("\n") };
    }
    case "social": {
      const items = Array.isArray(v.items) ? (v.items as Record<string, string>[]) : [];
      return { lines: items.map((i) => `${i.label ?? ""} | ${i.href ?? ""}`).join("\n") };
    }
    case "about":
      return {
        history: str("history"),
        vision: str("vision"),
        mission: Array.isArray(v.mission) ? (v.mission as string[]).join("\n") : "",
        board: str("board"),
        team: str("team"),
        // ค่าเก่าเก็บข้อความ license ไม่ใช่รหัสภาพ จึงไม่นำกลับมาแสดง
        licenseMediaId: str("licenseMediaId"),
        deedMediaId: str("deedMediaId"),
      };
    case "contact":
      return {
        address: str("address"),
        phone: str("phone"),
        email: str("email"),
        hours: str("hours"),
        lineOa: str("lineOa"),
        // การ์ดที่เผยแพร่ก่อนมีช่องนี้ไม่มีคีย์ mapUrl ให้ใช้แผนที่เริ่มต้น ส่วนที่ตั้งใจเว้นว่างเก็บเป็นค่าว่างและไม่แสดงแผนที่
        mapUrl: "mapUrl" in v ? str("mapUrl") : MAP_EMBED_DEFAULT,
      };
    case "donate":
      return {
        note: str("note"),
        bankName: str("bankName"),
        accountName: str("accountName"),
        accountNo: str("accountNo"),
        promptPay: str("promptPay"),
      };
  }
}

/** วันที่ตามเวลาไทยในรูป YYYY-MM-DD */
export function bangkokDate(value: Date): string {
  return new Date(value.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}
