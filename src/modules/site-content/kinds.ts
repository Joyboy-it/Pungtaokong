// ข้อกำหนดของเนื้อหาแต่ละประเภท ไฟล์นี้ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฟอร์มฝั่งผู้ใช้

export const CONTENT_KINDS = ["projects", "news", "testimonials", "sponsors", "announcements"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export function isContentKind(value: string): value is ContentKind {
  return (CONTENT_KINDS as readonly string[]).includes(value);
}

export type ContentStatus = "draft" | "published" | "archived" | "rejected";

export type FieldType = "text" | "textarea" | "number" | "date" | "image" | "checkbox" | "select";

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
  /** ประกาศชุมชนต้องมีคิวตรวจ และปฏิเสธพร้อมเหตุผลได้ */
  reviewQueue: boolean;
  fields: FieldSpec[];
};

const SORT_ORDER: FieldSpec = {
  name: "sortOrder",
  label: "ลำดับแสดง",
  type: "number",
  hint: "เลขน้อยแสดงก่อน ไม่กรอกถือเป็น 0",
};

export const KIND_SPECS: Record<ContentKind, KindSpec> = {
  projects: {
    label: "โครงการ",
    singular: "โครงการ",
    createLabel: "เพิ่มโครงการ",
    description: "โครงการที่แสดงในหน้าแรกและหน้าโครงการ",
    reviewQueue: false,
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
      { name: "coverMediaId", label: "ภาพปก", type: "image" },
      SORT_ORDER,
    ],
  },
  news: {
    label: "ข่าวและกิจกรรม",
    singular: "ข่าว",
    createLabel: "เพิ่มข่าว",
    description: "ข่าวและกิจกรรมล่าสุดของมูลนิธิ",
    reviewQueue: false,
    fields: [
      { name: "title", label: "หัวข้อข่าว", type: "text", required: true },
      { name: "newsDate", label: "วันที่ของข่าว", type: "date", required: true },
      { name: "summary", label: "สรุปสั้น", type: "textarea", required: true, rows: 3, hint: "ไม่เกิน 300 ตัวอักษร" },
      { name: "body", label: "เนื้อข่าว", type: "textarea", required: true, rows: 8, hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
      { name: "coverMediaId", label: "ภาพปก", type: "image" },
      SORT_ORDER,
    ],
  },
  testimonials: {
    label: "เสียงจากผู้รับประโยชน์และผู้บริจาค",
    singular: "ข้อความ",
    createLabel: "เพิ่มข้อความ",
    description: "ต้องได้รับความยินยอมจากเจ้าของคำพูดก่อนเสมอ",
    reviewQueue: false,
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
    reviewQueue: false,
    fields: [
      { name: "name", label: "ชื่อผู้สนับสนุน", type: "text", required: true },
      { name: "linkUrl", label: "เว็บไซต์ (ถ้ามี)", type: "text", hint: "ต้องขึ้นต้นด้วย https:// หรือ http://" },
      { name: "logoMediaId", label: "โลโก้", type: "image" },
      { name: "showFrom", label: "แสดงตั้งแต่วันที่", type: "date", hint: "ไม่กรอก = แสดงทันทีที่เผยแพร่" },
      { name: "showUntil", label: "แสดงถึงวันที่", type: "date", hint: "ไม่กรอก = ไม่มีวันหมดอายุ" },
      SORT_ORDER,
    ],
  },
  announcements: {
    label: "บอร์ดประกาศ",
    singular: "ประกาศ",
    createLabel: "เพิ่มประกาศ",
    description: "ประกาศชุมชนที่เจ้าหน้าที่กรอกเอง ต้องผ่านการตรวจก่อนขึ้นเว็บ",
    reviewQueue: true,
    fields: [
      { name: "title", label: "หัวข้อประกาศ", type: "text", required: true },
      {
        name: "category",
        label: "หมวด",
        type: "select",
        required: true,
        options: [
          { value: "กิจกรรม", label: "กิจกรรม" },
          { value: "รับสมัครงาน/อาสา", label: "รับสมัครงาน/อาสา" },
          { value: "ขอรับบริจาค", label: "ขอรับบริจาค" },
          { value: "ข่าวทั่วไป", label: "ข่าวทั่วไป" },
        ],
      },
      { name: "details", label: "รายละเอียด", type: "textarea", required: true, rows: 6, hint: "ไม่เกิน 2,000 ตัวอักษร" },
      { name: "contact", label: "ช่องทางติดต่อ (ถ้ามี)", type: "text" },
      { name: "imageMediaId", label: "ภาพประกอบ", type: "image" },
      { name: "showFrom", label: "แสดงตั้งแต่วันที่", type: "date", hint: "ไม่กรอก = แสดงทันทีที่เผยแพร่" },
      { name: "showUntil", label: "แสดงถึงวันที่", type: "date", hint: "ไม่กรอก = ไม่มีวันหมดอายุ" },
    ],
  },
};

export const STATUS_LABELS: Record<ContentStatus, string> = {
  draft: "ฉบับร่าง",
  published: "แสดงอยู่",
  archived: "เลิกแสดง",
  rejected: "ไม่อนุมัติ",
};

/** ประกาศชุมชนใช้คำตามขั้นตรวจ */
export const ANNOUNCEMENT_STATUS_LABELS: Record<ContentStatus, string> = {
  draft: "รอตรวจ",
  published: "อนุมัติแล้ว",
  archived: "เลิกแสดง",
  rejected: "ไม่อนุมัติ",
};

export function statusLabel(kind: ContentKind, status: ContentStatus): string {
  return (kind === "announcements" ? ANNOUNCEMENT_STATUS_LABELS : STATUS_LABELS)[status];
}

/** ค่าตั้งของหน้าเว็บ แต่ละการ์ดเก็บเป็นหนึ่งแถว (key) */
export const SETTING_KEYS = ["notice", "hero", "stats", "contact", "social", "about", "donate"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export function isSettingKey(value: string): value is SettingKey {
  return (SETTING_KEYS as readonly string[]).includes(value);
}

export type SettingCardSpec = { label: string; description: string; fields: FieldSpec[] };

export const SETTING_SPECS: Record<SettingKey, SettingCardSpec> = {
  notice: {
    label: "แถบประกาศด่วน",
    description: "แถบข้อความด้านบนสุดของทุกหน้า ปิดแถบได้โดยไม่ติ๊กช่องแสดง",
    fields: [
      { name: "enabled", label: "แสดงแถบประกาศ", type: "checkbox" },
      { name: "text", label: "ข้อความประกาศ", type: "text" },
      { name: "linkLabel", label: "ข้อความลิงก์ไปหน้าบริจาค", type: "text", hint: "ไม่กรอก = ไม่มีลิงก์" },
    ],
  },
  hero: {
    label: "ส่วนต้อนรับหน้าแรก",
    description: "หัวข้อใหญ่ ข้อความนำ และภาพบนสุดของหน้าแรก",
    fields: [
      { name: "heading", label: "หัวข้อใหญ่", type: "text", required: true },
      { name: "lead", label: "ข้อความนำ", type: "textarea", required: true, rows: 3 },
      { name: "imageMediaId", label: "ภาพ", type: "image" },
      { name: "imageAlt", label: "คำอธิบายภาพ", type: "text", hint: "สำหรับผู้ใช้โปรแกรมอ่านหน้าจอ กรอกเมื่อมีภาพ" },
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
      { name: "lineOa", label: "LINE OA", type: "text" },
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
      { name: "license", label: "เลขทะเบียนและใบอนุญาต", type: "textarea", rows: 2 },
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
