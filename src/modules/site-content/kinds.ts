// ข้อกำหนดของเนื้อหาแต่ละประเภท ไฟล์นี้ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฟอร์มฝั่งผู้ใช้

import { FACEBOOK_DEFAULTS } from "./facebook";

export const CONTENT_KINDS = ["projects", "news", "albums", "products", "testimonials", "sponsors", "books"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export function isContentKind(value: string): value is ContentKind {
  return (CONTENT_KINDS as readonly string[]).includes(value);
}

export type ContentStatus = "draft" | "published" | "archived";

/** pdfPages = ไฟล์ PDF ที่แปลงเป็นหน้าหนังสือ ค่าฟอร์มคือรหัสงานอัปโหลด (ADR 0015), albumItems = รายการภาพและวิดีโอ YouTube (ADR 0019) */
export type FieldType = "text" | "textarea" | "number" | "money" | "date" | "image" | "images" | "albumItems" | "checkbox" | "select" | "pdfPages";

export type FieldSpec = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  hint?: string;
  rows?: number;
  options?: { value: string; label: string }[];
};

export type KindSpec = {
  /** ชื่อหมวดแบบพหูพจน์ที่ผู้ใช้เห็น */
  label: string;
  /** ชื่อรายการหนึ่งชิ้น */
  singular: string;
  /** ชื่อปุ่มสร้างใหม่ */
  createLabel: string;
  /** คำอธิบายหน้ารายการ */
  description: string;
  fields: FieldSpec[];
};

const SORT_ORDER: FieldSpec = {
  name: "sortOrder",
  label: "ลำดับแสดง",
  type: "number",
  hint: "เลขน้อยแสดงก่อน ไม่กรอกถือเป็น 0 ถ้าเลขเท่ากัน รายการที่เผยแพร่ใหม่กว่าแสดงก่อน",
};

/** ข่าวเรียงตามวันที่ของข่าวก่อน ลำดับจึงใช้เฉพาะข่าวที่วันที่เดียวกัน */
const NEWS_SORT_ORDER: FieldSpec = {
  ...SORT_ORDER,
  hint: "ใช้เรียงเฉพาะข่าวที่วันที่เดียวกัน เลขน้อยแสดงก่อน ไม่กรอกถือเป็น 0",
};

export const KIND_SPECS: Record<ContentKind, KindSpec> = {
  projects: {
    label: "โครงการ",
    singular: "โครงการ",
    createLabel: "เพิ่มโครงการ",
    description: "โครงการที่แสดงในหน้าแรกและหน้าโครงการ",
    fields: [
      { name: "title", label: "ชื่อโครงการ", type: "text", required: true },
      { name: "summary", label: "สรุปสั้น", type: "textarea", required: true, rows: 3, hint: "ไม่เกิน 300 ตัวอักษร" },
      { name: "body", label: "รายละเอียด", type: "textarea", required: true, rows: 8, hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
      { name: "progress", label: "ความคืบหน้า (ร้อยละ)", type: "number", hint: "0 ถึง 100" },
      {
        name: "projectState",
        label: "สถานะโครงการ",
        type: "select",
        required: true,
        options: [
          { value: "ongoing", label: "กำลังดำเนินการ" },
          { value: "done", label: "เสร็จสิ้นแล้ว" },
        ],
      },
      { name: "featured", label: "แสดงเป็นโครงการเด่นบนหน้าแรก", type: "checkbox" },
      { name: "galleryMediaIds", label: "อัลบั้มภาพ", type: "images", hint: "เลือกภาพหนึ่งใบเป็นภาพปกสำหรับการ์ดรายการ" },
      SORT_ORDER,
    ],
  },
  news: {
    label: "ข่าวและกิจกรรม",
    singular: "ข่าว",
    createLabel: "เพิ่มข่าว",
    description: "ข่าวและกิจกรรมล่าสุดของมูลนิธิ",
    fields: [
      { name: "title", label: "หัวข้อข่าว", type: "text", required: true },
      { name: "newsDate", label: "วันที่ของข่าว", type: "date", required: true },
      { name: "summary", label: "สรุปสั้น", type: "textarea", required: true, rows: 3, hint: "ไม่เกิน 300 ตัวอักษร" },
      { name: "body", label: "เนื้อข่าว", type: "textarea", required: true, rows: 8, hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
      { name: "galleryMediaIds", label: "อัลบั้มภาพ", type: "images", hint: "เลือกภาพหนึ่งใบเป็นภาพปกสำหรับการ์ดรายการ" },
      NEWS_SORT_ORDER,
    ],
  },
  albums: {
    label: "อัลบั้มกิจกรรม",
    singular: "อัลบั้มกิจกรรม",
    createLabel: "เพิ่มอัลบั้มกิจกรรม",
    description: "ภาพถ่ายและวิดีโอ YouTube ประทับใจในแต่ละกิจกรรมของมูลนิธิ",
    fields: [
      { name: "title", label: "ชื่อกิจกรรม / อัลบั้ม", type: "text", required: true },
      { name: "eventDate", label: "วันที่จัดกิจกรรม", type: "date", required: true },
      { name: "category", label: "หมวดกิจกรรม", type: "text", hint: "เช่น งานบุญประจำปี ช่วยเหลือสังคม หรือประมูลการกุศล" },
      { name: "location", label: "สถานที่จัดกิจกรรม", type: "text" },
      { name: "summary", label: "คำโปรยสั้น", type: "textarea", rows: 3, hint: "ไม่เกิน 300 ตัวอักษร แสดงในการ์ดและหัวหน้าอัลบั้ม" },
      { name: "body", label: "เรื่องเล่าบรรยากาศกิจกรรม", type: "textarea", rows: 6, hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
      { name: "featured", label: "ปักหมุดแสดงในส่วนอัลบั้มเด่นบนหน้าแรก", type: "checkbox" },
      {
        name: "items",
        label: "ภาพถ่ายและวิดีโอในอัลบั้ม",
        type: "albumItems",
        hint: "ใส่ได้สูงสุด 100 รายการ เลือกหนึ่งภาพเป็นภาพปก และปักหมุดภาพเด่นได้",
      },
      NEWS_SORT_ORDER,
    ],
  },
  products: {
    label: "สินค้า",
    singular: "สินค้า",
    createLabel: "เพิ่มสินค้า",
    description: "สินค้าที่แสดงบนหน้าเว็บและส่วนสินค้าใหม่ สั่งซื้อผ่าน LINE OA",
    fields: [
      { name: "title", label: "ชื่อสินค้า", type: "text", required: true },
      { name: "sku", label: "รหัสสินค้า", type: "text" },
      { name: "category", label: "หมวดหมู่", type: "text", hint: "เช่น ของที่ระลึก หรือ วัตถุมงคล (หน้าเว็บสร้างปุ่มกรองตามหมวดที่มีอัตโนมัติ)" },
      { name: "price", label: "ราคา (บาท)", type: "money", required: true, hint: "ตัวเลขเท่านั้น เช่น 350 หรือ 1,250.00" },
      {
        name: "availability",
        label: "สถานะสินค้า",
        type: "select",
        required: true,
        options: [
          { value: "in_stock", label: "พร้อมจำหน่าย" },
          { value: "out_of_stock", label: "สินค้าหมดชั่วคราว" },
        ],
      },
      { name: "isNew", label: "แสดงในส่วน “สินค้าใหม่” บนหน้าแรก", type: "checkbox" },
      { name: "summary", label: "คำอธิบายสั้น", type: "textarea", rows: 3, hint: "ไม่เกิน 300 ตัวอักษร" },
      { name: "body", label: "รายละเอียดสินค้า", type: "textarea", rows: 8, hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
      { name: "galleryMediaIds", label: "อัลบั้มภาพสินค้า", type: "images", hint: "เลือกภาพหนึ่งใบเป็นภาพปกสำหรับการ์ดรายการ" },
      SORT_ORDER,
    ],
  },
  testimonials: {
    label: "เสียงจากผู้รับประโยชน์และผู้บริจาค",
    singular: "ข้อความ",
    createLabel: "เพิ่มข้อความ",
    description: "ต้องได้รับความยินยอมจากเจ้าของคำพูดก่อนเสมอ",
    fields: [
      { name: "quote", label: "ข้อความ", type: "textarea", required: true, rows: 4, hint: "ไม่เกิน 500 ตัวอักษร" },
      { name: "who", label: "ผู้พูด (ชื่อหรือคำเรียก)", type: "text", required: true },
      {
        name: "consentNote",
        label: "บันทึกความยินยอม",
        type: "text",
        required: true,
        hint: "เช่น ได้รับความยินยอมเป็นลายลักษณ์อักษรเมื่อวันที่ใด ใครเป็นผู้เก็บ (ไม่แสดงบนเว็บ)",
      },
      SORT_ORDER,
    ],
  },
  sponsors: {
    label: "ผู้สนับสนุนหลัก",
    singular: "ผู้สนับสนุน",
    createLabel: "เพิ่มผู้สนับสนุน",
    description: "โลโก้และชื่อผู้สนับสนุน ตั้งช่วงเวลาแสดงได้",
    fields: [
      { name: "name", label: "ชื่อผู้สนับสนุน", type: "text", required: true },
      { name: "linkUrl", label: "เว็บไซต์ (ถ้ามี)", type: "text", hint: "ต้องขึ้นต้นด้วย https:// หรือ http://" },
      { name: "logoMediaId", label: "โลโก้", type: "image" },
      { name: "showFrom", label: "แสดงตั้งแต่วันที่", type: "date", hint: "ไม่กรอก = แสดงทันทีที่เผยแพร่" },
      { name: "showUntil", label: "แสดงถึงวันที่", type: "date", hint: "ไม่กรอก = ไม่มีวันหมดอายุ" },
      SORT_ORDER,
    ],
  },
  books: {
    label: "หนังสือและวารสาร",
    singular: "หนังสือ",
    createLabel: "เพิ่มหนังสือ",
    description: "หนังสือประชาสัมพันธ์และวารสารที่ผู้เยี่ยมชมพลิกอ่านได้ สร้างจากไฟล์ PDF",
    fields: [
      { name: "title", label: "ชื่อหนังสือ", type: "text", required: true },
      { name: "issueDate", label: "วันที่ออกเล่ม", type: "date", required: true },
      {
        name: "uploadId",
        label: "ไฟล์ PDF",
        type: "pdfPages",
        required: true,
        hint: "ไม่เกิน 1,000 หน้า และไม่เกิน 1 GB ไม่รับไฟล์ที่มีรหัสผ่าน ระบบแปลงเป็นภาพทีละหน้าในเครื่องของคุณ แล้วเก็บไฟล์ต้นฉบับไว้เป็นส่วนตัว",
      },
      SORT_ORDER,
    ],
  },
};

export const STATUS_LABELS: Record<ContentStatus, string> = {
  draft: "ฉบับร่าง",
  published: "แสดงอยู่",
  archived: "เลิกแสดง",
};

export function statusLabel(status: ContentStatus): string {
  return STATUS_LABELS[status];
}

/** ป้ายสถานะในรายการ: รายการที่แสดงอยู่และมีฉบับแก้ไขรออยู่บอกไว้ด้วย (ADR 0012) */
export function itemStateLabel(status: ContentStatus, hasDraft: boolean): string {
  const base = statusLabel(status);
  if (status !== "published" || !hasDraft) return base;
  return `${base} · มีฉบับแก้ไขรอเผยแพร่`;
}

export type WindowState = "active" | "upcoming" | "expired";

/** ช่วงเวลาแสดง ณ เวลา now: ว่างด้านใดถือว่าไม่จำกัดด้านนั้น ขอบทั้งสองด้านนับว่าอยู่ในช่วง */
export function windowState(now: Date, showFrom: Date | null, showUntil: Date | null): WindowState {
  if (showFrom && now < showFrom) return "upcoming";
  if (showUntil && now > showUntil) return "expired";
  return "active";
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** วันที่ตามเวลาไทยในรูป YYYY-MM-DD */
export function bangkokDayOf(value: Date): string {
  return new Date(value.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** หน้าสาธารณะที่ลิงก์จากหน้าแรกได้ เฉพาะหน้าที่สร้างแล้ว (มีเทสต์ตรวจว่าทุกรายการมี page.tsx) */
export const LINK_DESTINATIONS = [
  { value: "/donate", label: "หน้าบริจาค" },
  { value: "/projects", label: "โครงการและกิจกรรม" },
  { value: "/news", label: "ข่าวสารและบทความ" },
  { value: "/albums", label: "อัลบั้มกิจกรรม" },
  { value: "/books", label: "วารสารและหนังสือ" },
  { value: "/products", label: "สินค้า" },
  { value: "/about", label: "เกี่ยวกับเรา" },
  { value: "/contact", label: "ติดต่อเรา" },
  { value: "/stories", label: "เสียงจากผู้รับประโยชน์และผู้บริจาค" },
  { value: "/sponsors", label: "ผู้สนับสนุนหลัก" },
] as const;
export type LinkHref = (typeof LINK_DESTINATIONS)[number]["value"];

/** ค่าเริ่มต้นของลิงก์และปุ่มที่หน้าแรกเคยฮาร์ดโค้ด ช่องที่เว้นว่างและค่าที่เผยแพร่ก่อนมีช่องเหล่านี้ใช้ค่าชุดนี้ */
export const NOTICE_LINK_DEFAULT: LinkHref = "/donate";
export const HERO_BUTTON_DEFAULTS: { primaryLabel: string } = {
  primaryLabel: "บริจาคเลย",
};

/** ตัวเลือกปลายทาง โดยให้ค่าที่ต้องการเป็นตัวแรก (ช่องเลือกที่ต้องกรอกใช้ตัวเลือกแรกเป็นค่าเริ่มต้น) */
const destinationOptions = (first: LinkHref) => [
  ...LINK_DESTINATIONS.filter((item) => item.value === first),
  ...LINK_DESTINATIONS.filter((item) => item.value !== first),
].map((item) => ({ value: item.value as string, label: item.label as string }));

/** ค่าตั้งของหน้าเว็บ แต่ละการ์ดเก็บเป็นหนึ่งแถว (key) */
export const SETTING_KEYS = ["identity", "notice", "hero", "homeBand", "facebook", "stats", "contact", "social", "about", "donate"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export function isSettingKey(value: string): value is SettingKey {
  return (SETTING_KEYS as readonly string[]).includes(value);
}

export type SettingCardSpec = { label: string; description: string; fields: FieldSpec[] };

export const SETTING_SPECS: Record<SettingKey, SettingCardSpec> = {
  identity: {
    label: "ข้อมูลมูลนิธิ",
    description:
      "ชื่อ คำอธิบายสั้น และโลโก้ของมูลนิธิ ใช้ที่แถบเมนูของเว็บสาธารณะและหลังบ้าน ท้ายหน้า ชื่อแท็บเบราว์เซอร์ การแชร์ลิงก์ และหัวใบรับเงิน/บิลที่พิมพ์",
    fields: [
      { name: "name", label: "ชื่อมูลนิธิ", type: "text", required: true, hint: "ใช้เป็นคำอธิบายโลโก้สำหรับผู้ใช้โปรแกรมอ่านหน้าจอด้วย" },
      { name: "tagline", label: "คำอธิบายสั้น", type: "text", hint: "ใช้เป็นคำอธิบายเว็บในผลค้นหาและการแชร์ลิงก์ ไม่กรอก = ใช้ข้อความเดิมของเว็บ" },
      {
        name: "logoMediaId",
        label: "โลโก้",
        type: "image",
        hint: "แนะนำภาพแนวนอนพื้นโปร่งใส (PNG หรือ WebP) ไม่รับ SVG ไม่ตั้งโลโก้ = แถบเมนูแสดงไอคอนแทน",
      },
    ],
  },
  notice: {
    label: "แถบประกาศด่วน",
    description: "แถบข้อความด้านบนสุดของหน้าแรก ปิดแถบได้โดยไม่ติ๊กช่องแสดง หรือตั้งวันที่แสดงถึงให้แถบหายเอง",
    fields: [
      { name: "enabled", label: "แสดงแถบประกาศ", type: "checkbox" },
      { name: "text", label: "ข้อความประกาศ", type: "text" },
      { name: "linkLabel", label: "ข้อความลิงก์", type: "text", hint: "ไม่กรอก = ไม่มีลิงก์" },
      {
        name: "linkHref",
        label: "ปลายทางลิงก์",
        type: "select",
        required: true,
        hint: "ใช้เมื่อกรอกข้อความลิงก์",
        options: destinationOptions("/donate"),
      },
      { name: "showUntil", label: "แสดงถึงวันที่", type: "date", hint: "ไม่กรอก = ไม่มีวันหมดอายุ แถบหายหลังสิ้นวันนี้ตามเวลาไทย" },
    ],
  },
  hero: {
    label: "ส่วนต้อนรับหน้าแรก",
    description: "หัวข้อใหญ่ ข้อความนำ ภาพ และปุ่มบริจาคบนสุดของหน้าแรก",
    fields: [
      { name: "heading", label: "หัวข้อใหญ่", type: "text", required: true },
      { name: "lead", label: "ข้อความนำ", type: "textarea", required: true, rows: 3 },
      { name: "imageMediaId", label: "ภาพ", type: "image" },
      { name: "imageAlt", label: "คำอธิบายภาพ", type: "text", hint: "สำหรับผู้ใช้โปรแกรมอ่านหน้าจอ กรอกเมื่อมีภาพ" },
      { name: "primaryLabel", label: "ข้อความปุ่มบริจาค", type: "text", hint: "ปุ่มสีทองไปหน้าบริจาคเสมอ ไม่กรอก = บริจาคเลย" },
    ],
  },
  homeBand: {
    label: "พื้นหลังโซนโครงการ ข่าว และวารสาร",
    description: "ภาพใบเดียวอยู่หลังโครงการเด่น ข่าวและกิจกรรม และวารสารบนหน้าแรก ไม่ตั้งภาพ = ใช้สีพื้นเดิม",
    fields: [
      { name: "imageMediaId", label: "ภาพพื้นหลัง", type: "image", hint: "แนะนำภาพกว้างโทนอ่อน ไม่มีตัวหนังสือในรูป" },
      { name: "imageAlt", label: "คำอธิบายภาพ", type: "text", hint: "สำหรับผู้ใช้โปรแกรมอ่านหน้าจอ กรอกเมื่อมีภาพ" },
    ],
  },
  facebook: {
    label: "ฟีด Facebook",
    description:
      "ไทม์ไลน์เพจ Facebook ของมูลนิธิบนหน้าแรก โหลดจาก Facebook ทันทีที่ผู้เยี่ยมชมเปิดหน้าแรก เนื้อหาเป็นของ Facebook มูลนิธิไม่ได้ตรวจก่อนขึ้นเว็บ",
    fields: [
      { name: "enabled", label: "แสดงฟีด Facebook", type: "checkbox" },
      {
        name: "pageUrl",
        label: "ลิงก์เพจ Facebook",
        type: "text",
        hint: "ต้องขึ้นต้นด้วย https:// ของ facebook.com และเป็นเพจ (โปรไฟล์ส่วนตัวฝังไม่ได้) ไม่กรอก = ใช้เพจของมูลนิธิที่ตั้งไว้",
      },
      { name: "heading", label: "หัวข้อ", type: "text", hint: `ไม่กรอก = ${FACEBOOK_DEFAULTS.heading}` },
    ],
  },
  stats: {
    label: "ตัวเลขสรุป",
    description: "ตัวเลขผลงานที่แสดงใต้ส่วนต้อนรับ ไม่ดึงจากบัญชี พิมพ์เอง",
    fields: [
      {
        name: "lines",
        label: "รายการตัวเลข (บรรทัดละหนึ่งรายการ ไม่เกิน 4 รายการ)",
        type: "textarea",
        rows: 5,
        hint: "รูปแบบ: ตัวเลข | หน่วย | คำอธิบาย เช่น 1,200 | คน | ได้รับความช่วยเหลือแล้ว",
      },
    ],
  },
  contact: {
    label: "ข้อมูลติดต่อ",
    description: "แสดงในหน้าติดต่อเราและท้ายเว็บ",
    fields: [
      { name: "address", label: "ที่อยู่", type: "textarea", rows: 3 },
      { name: "phone", label: "โทรศัพท์", type: "text" },
      { name: "email", label: "อีเมล", type: "text" },
      { name: "hours", label: "เวลาทำการ", type: "text" },
      { name: "lineOa", label: "LINE OA", type: "text", hint: "กรอก ID ที่ขึ้นต้นด้วย @ เช่น @pungtaokong หรือลิงก์ lin.ee เพื่อใช้กับปุ่มสั่งซื้อสินค้า" },
      {
        name: "mapUrl",
        label: "ลิงก์แผนที่ Google",
        type: "textarea",
        rows: 3,
        hint: "วางเฉพาะค่าใน src ของโค้ดฝังจาก Google Maps ไม่กรอก = ไม่แสดงแผนที่",
      },
    ],
  },
  social: {
    label: "ลิงก์โซเชียล",
    description: "แสดงท้ายเว็บ ถ้าไม่มีรายการจะไม่แสดงหัวข้อโซเชียล",
    fields: [
      {
        name: "lines",
        label: "รายการลิงก์ (บรรทัดละหนึ่งรายการ ไม่เกิน 6 รายการ)",
        type: "textarea",
        rows: 4,
        hint: "รูปแบบ: ชื่อ | https://ที่อยู่ลิงก์ เช่น Facebook | https://facebook.com/ชื่อเพจ",
      },
    ],
  },
  about: {
    label: "หน้าเกี่ยวกับเรา",
    description: "ประวัติ วิสัยทัศน์ พันธกิจ และข้อมูลทางกฎหมายของมูลนิธิ",
    fields: [
      { name: "history", label: "ประวัติความเป็นมา", type: "textarea", rows: 5 },
      { name: "vision", label: "วิสัยทัศน์", type: "textarea", rows: 2 },
      { name: "mission", label: "พันธกิจ (บรรทัดละหนึ่งข้อ)", type: "textarea", rows: 4 },
      { name: "board", label: "คณะกรรมการ", type: "textarea", rows: 3 },
      { name: "team", label: "ทีมงาน", type: "textarea", rows: 3 },
      { name: "licenseMediaId", label: "ใบอนุญาตจัดตั้ง", type: "image", hint: "ภาพใบอนุญาตจัดตั้งสมาคมหรือองค์การ" },
      { name: "deedMediaId", label: "โฉนดที่ดิน", type: "image", hint: "ภาพโฉนดที่ดิน ใส่โฉนดหลายฉบับในรูปเดียวกันได้" },
    ],
  },
  donate: {
    label: "ช่องทางบริจาค",
    description: "ข้อมูลบัญชีที่แสดงในหน้าบริจาค ตรวจความถูกต้องทุกครั้งก่อนเผยแพร่",
    fields: [
      { name: "note", label: "ข้อความแจ้งผู้บริจาค", type: "textarea", rows: 3 },
      { name: "bankName", label: "ธนาคาร", type: "text" },
      { name: "accountName", label: "ชื่อบัญชี", type: "text" },
      { name: "accountNo", label: "เลขที่บัญชี", type: "text" },
      { name: "promptPay", label: "พร้อมเพย์", type: "text" },
    ],
  },
};
