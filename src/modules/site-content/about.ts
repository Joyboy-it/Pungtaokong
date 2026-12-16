import { z } from "zod";
import { SiteContentError } from "./internal/errors";

export const ABOUT_DIRECTORY_ICONS = ["users", "shield", "userCheck", "building"] as const;
export type AboutDirectoryIcon = (typeof ABOUT_DIRECTORY_ICONS)[number];

export type AboutTimelineItem = {
  year: string;
  description: string;
};

export type AboutPerson = {
  name: string;
  role: string;
};

export type AboutCommitteeGroup = {
  title: string;
  members: AboutPerson[];
};

export type AboutDirectoryGroup = {
  title: string;
  summary: string;
  icon: AboutDirectoryIcon;
  members: AboutPerson[];
};

export type AboutDocumentItem = {
  title: string;
  mediaId: string;
};

export type AboutSetting = {
  heroSubtitle: string;
  heroTagline: string;
  heroBannerMediaId: string | null;
  history: string;
  historyImageMediaId: string | null;
  historyImageAlt: string;
  timeline: AboutTimelineItem[];
  vision: string;
  mission: string[];
  chairpersonName: string;
  chairpersonRole: string;
  committees: AboutCommitteeGroup[];
  directories: AboutDirectoryGroup[];
  documents: AboutDocumentItem[];
};

export const ABOUT_LIMITS = {
  timeline: 20,
  mission: 20,
  committees: 20,
  directories: 12,
  membersPerGroup: 100,
  documents: 20,
} as const;

export function emptyAboutSetting(): AboutSetting {
  return {
    heroSubtitle: "",
    heroTagline: "",
    heroBannerMediaId: null,
    history: "",
    historyImageMediaId: null,
    historyImageAlt: "",
    timeline: [],
    vision: "",
    mission: [],
    chairpersonName: "",
    chairpersonRole: "",
    committees: [],
    directories: [],
    documents: [],
  };
}

/** แปลงข้อความรายชื่อหลายบรรทัด (รูปแบบ "ชื่อ | ตำแหน่ง" หรือ "ชื่อ") เป็นรายการบุคคล */
export function parsePersonLines(raw: string): AboutPerson[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [name = "", ...rest] = line.split("|").map((part) => part.trim());
      return { name, role: rest.join(" | ").trim() };
    })
    .filter((person) => person.name.length > 0);
}

const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label}ต้องเป็นข้อความ` })
    .trim()
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`);

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `กรุณากรอก${label}` })
    .trim()
    .min(1, `กรุณากรอก${label}`)
    .max(max, `${label}ยาวเกิน ${max} ตัวอักษร`);

const optionalMediaId = (label: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value, ctx): string | null => {
      if (value === null || value === undefined) return null;
      const trimmed = value.trim();
      if (trimmed === "") return null;
      if (!z.string().uuid().safeParse(trimmed).success) {
        ctx.addIssue({ code: "custom", message: `${label}ไม่ถูกต้อง กรุณาเลือกภาพใหม่` });
        return z.NEVER;
      }
      return trimmed;
    });

const requiredMediaId = (label: string) =>
  z
    .string({ error: `กรุณาอัปโหลดภาพ${label}` })
    .trim()
    .refine((value) => z.string().uuid().safeParse(value).success, `กรุณาอัปโหลดภาพ${label}`);

const personSchema = z.object({
  name: requiredText("ชื่อ-สกุล", 150),
  role: optionalText("ตำแหน่ง", 150).default(""),
});

const timelineItemSchema = z.object({
  year: requiredText("ปี พ.ศ.", 60),
  description: requiredText("เหตุการณ์ในไทม์ไลน์", 200),
});

const committeeGroupSchema = z.object({
  title: requiredText("ชื่อชุดคณะกรรมการ", 150),
  members: z
    .array(personSchema)
    .max(ABOUT_LIMITS.membersPerGroup, `แต่ละชุดคณะกรรมการใส่รายชื่อได้ไม่เกิน ${ABOUT_LIMITS.membersPerGroup} รายชื่อ`)
    .default([]),
});

const directoryGroupSchema = z.object({
  title: requiredText("ชื่อกลุ่มทำเนียบ", 150),
  summary: optionalText("คำอธิบายสั้นของกลุ่มทำเนียบ", 240).default(""),
  icon: z.enum(ABOUT_DIRECTORY_ICONS, { error: "กรุณาเลือกไอคอนของกลุ่มทำเนียบ" }).default("users"),
  members: z
    .array(personSchema)
    .max(ABOUT_LIMITS.membersPerGroup, `แต่ละกลุ่มทำเนียบใส่รายชื่อได้ไม่เกิน ${ABOUT_LIMITS.membersPerGroup} รายชื่อ`)
    .default([]),
});

const documentItemSchema = z.object({
  title: requiredText("ชื่อเอกสาร", 150),
  mediaId: requiredMediaId("เอกสาร"),
});

const aboutSchema = z
  .object({
    heroSubtitle: optionalText("ข้อความรองใต้หัวข้อ", 120).default(""),
    heroTagline: optionalText("คำโปรยใต้หัวข้อ", 240).default(""),
    heroBannerMediaId: optionalMediaId("ภาพส่วนหัวหน้าเกี่ยวกับเรา"),
    history: optionalText("ประวัติความเป็นมา", 8000).default(""),
    historyImageMediaId: optionalMediaId("ภาพประกอบประวัติความเป็นมา"),
    historyImageAlt: optionalText("คำอธิบายภาพประวัติความเป็นมา", 200).default(""),
    timeline: z
      .array(timelineItemSchema)
      .max(ABOUT_LIMITS.timeline, `ไทม์ไลน์มีได้ไม่เกิน ${ABOUT_LIMITS.timeline} รายการ`)
      .default([]),
    vision: optionalText("วิสัยทัศน์", 1000).default(""),
    mission: z
      .array(z.string({ error: "พันธกิจต้องเป็นข้อความ" }).trim().max(300, "พันธกิจแต่ละข้อยาวเกิน 300 ตัวอักษร"))
      .transform((items) => items.filter((item) => item.length > 0))
      .refine((items) => items.length <= ABOUT_LIMITS.mission, `พันธกิจมีได้ไม่เกิน ${ABOUT_LIMITS.mission} ข้อ`)
      .default([]),
    chairpersonName: optionalText("ชื่อประธานกรรมการ", 150).default(""),
    chairpersonRole: optionalText("ตำแหน่งประธานกรรมการ", 150).default(""),
    committees: z
      .array(committeeGroupSchema)
      .max(ABOUT_LIMITS.committees, `ชุดคณะกรรมการมีได้ไม่เกิน ${ABOUT_LIMITS.committees} ชุด`)
      .default([]),
    directories: z
      .array(directoryGroupSchema)
      .max(ABOUT_LIMITS.directories, `กลุ่มทำเนียบมีได้ไม่เกิน ${ABOUT_LIMITS.directories} กลุ่ม`)
      .default([]),
    documents: z
      .array(documentItemSchema)
      .max(ABOUT_LIMITS.documents, `เอกสารใบอนุญาตมีได้ไม่เกิน ${ABOUT_LIMITS.documents} ใบ`)
      .default([]),
  })
  .superRefine((value, ctx) => {
    if (value.historyImageMediaId && value.historyImageAlt === "") {
      ctx.addIssue({ code: "custom", message: "กรุณากรอกคำอธิบายภาพประวัติความเป็นมา" });
    }
  });

/** ตรวจโครงสร้างข้อมูลหน้าเกี่ยวกับเราแล้วคืนค่าพร้อมบันทึก */
export function parseAboutSetting(raw: unknown): AboutSetting {
  const result = aboutSchema.safeParse(raw);
  if (!result.success) {
    throw new SiteContentError("INVALID_INPUT", result.error.issues[0]?.message ?? "ข้อมูลหน้าเกี่ยวกับเราไม่ถูกต้อง");
  }
  return result.data;
}

const isUuid = (value: unknown): value is string => typeof value === "string" && z.string().uuid().safeParse(value.trim()).success;

/** แปลงข้อมูล about ที่เก็บในฐานข้อมูล (รองรับทั้งรุ่นใหม่และรุ่นเก่าก่อนมี 5 ส่วน) */
export function coerceLegacyAbout(stored: unknown): AboutSetting | null {
  if (stored === null || typeof stored !== "object" || Array.isArray(stored)) return null;
  const v = stored as Record<string, unknown>;

  const hasNewDocuments = Array.isArray(v.documents);
  const documents: AboutDocumentItem[] = hasNewDocuments
    ? (v.documents as AboutDocumentItem[])
    : [
        ...(isUuid(v.licenseMediaId) ? [{ title: "ใบอนุญาตจัดตั้ง", mediaId: v.licenseMediaId.trim() }] : []),
        ...(isUuid(v.deedMediaId) ? [{ title: "โฉนดที่ดิน", mediaId: v.deedMediaId.trim() }] : []),
      ];

  const hasNewCommittees = Array.isArray(v.committees);
  const legacyBoard = typeof v.board === "string" ? v.board.trim() : "";
  const committees: AboutCommitteeGroup[] = hasNewCommittees
    ? (v.committees as AboutCommitteeGroup[])
    : legacyBoard
      ? [{ title: "คณะกรรมการ", members: parsePersonLines(legacyBoard) }]
      : [];

  const hasNewDirectories = Array.isArray(v.directories);
  const legacyTeam = typeof v.team === "string" ? v.team.trim() : "";
  const directories: AboutDirectoryGroup[] = hasNewDirectories
    ? (v.directories as AboutDirectoryGroup[])
    : legacyTeam
      ? [{ title: "ทีมงาน", summary: "", icon: "users", members: parsePersonLines(legacyTeam) }]
      : [];

  const candidate = {
    heroSubtitle: "heroSubtitle" in v ? v.heroSubtitle : "",
    heroTagline: "heroTagline" in v ? v.heroTagline : "",
    heroBannerMediaId: "heroBannerMediaId" in v ? v.heroBannerMediaId : null,
    history: "history" in v ? v.history : "",
    historyImageMediaId: "historyImageMediaId" in v ? v.historyImageMediaId : null,
    historyImageAlt:
      "historyImageAlt" in v
        ? v.historyImageAlt
        : isUuid(v.historyImageMediaId)
          ? "ภาพประวัติความเป็นมาของมูลนิธิ"
          : "",
    timeline: "timeline" in v ? v.timeline : [],
    vision: "vision" in v ? v.vision : "",
    mission: "mission" in v ? v.mission : [],
    chairpersonName: "chairpersonName" in v ? v.chairpersonName : "",
    chairpersonRole: "chairpersonRole" in v ? v.chairpersonRole : "",
    committees,
    directories,
    documents,
  };

  try {
    return parseAboutSetting(candidate);
  } catch {
    return null;
  }
}

/** รหัสภาพทั้งหมดที่หน้าเกี่ยวกับเราอ้างถึง (ใช้ตรวจสิทธิ์เปิดภาพสาธารณะและตรวจการมีอยู่ใน site_media) */
export function extractAboutMediaIds(about: AboutSetting | null | undefined): string[] {
  if (!about) return [];
  const ids = new Set<string>();
  if (about.heroBannerMediaId) ids.add(about.heroBannerMediaId);
  if (about.historyImageMediaId) ids.add(about.historyImageMediaId);
  for (const doc of about.documents) {
    if (doc.mediaId) ids.add(doc.mediaId);
  }
  return Array.from(ids);
}
