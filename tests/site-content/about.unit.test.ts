import { describe, expect, it } from "vitest";
import {
  ABOUT_LIMITS,
  coerceLegacyAbout,
  emptyAboutSetting,
  extractAboutMediaIds,
  parseAboutSetting,
  parsePersonLines,
} from "@/modules/site-content";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

function fail(run: () => unknown, pattern: RegExp) {
  expect(run).toThrowError(expect.objectContaining({ name: "SiteContentError", code: "INVALID_INPUT", message: expect.stringMatching(pattern) }));
}

describe("parseAboutSetting", () => {
  it("accepts a complete 5-section about payload and trims strings", () => {
    const parsed = parseAboutSetting({
      heroSubtitle: "  ABOUT THE FOUNDATION  ",
      heroTagline: "  รู้จักประวัติ  ",
      heroBannerMediaId: UUID_1,
      history: "  ประวัติความเป็นมา  ",
      historyImageMediaId: UUID_2,
      historyImageAlt: "ด้านหน้าศาลเจ้า",
      timeline: [{ year: " พ.ศ. 2495 ", description: " เริ่มก่อตั้งมูลนิธิ " }],
      vision: " องค์กรโปร่งใส ",
      mission: [" ข้อ 1 ", "   ", " ข้อ 2 "],
      chairpersonName: " นายประธาน ตัวอย่าง ",
      chairpersonRole: " ประธานกรรมการ ",
      committees: [
        { title: " คณะกรรมการบริหาร ", members: [{ name: " สมชาย ", role: " เหรัญญิก " }] },
      ],
      directories: [
        { title: " กลุ่มเลขานุการ ", summary: " รายชื่อตามต้นฉบับ ", icon: "shield", members: [{ name: " สมหญิง ", role: "" }] },
      ],
      documents: [{ title: " ใบอนุญาตจัดตั้ง ", mediaId: UUID_3 }],
    });

    expect(parsed.heroSubtitle).toBe("ABOUT THE FOUNDATION");
    expect(parsed.mission).toEqual(["ข้อ 1", "ข้อ 2"]);
    expect(parsed.timeline).toEqual([{ year: "พ.ศ. 2495", description: "เริ่มก่อตั้งมูลนิธิ" }]);
    expect(parsed.committees[0]?.members[0]).toEqual({ name: "สมชาย", role: "เหรัญญิก" });
    expect(parsed.directories[0]?.icon).toBe("shield");
    expect(parsed.documents).toEqual([{ title: "ใบอนุญาตจัดตั้ง", mediaId: UUID_3 }]);
  });

  it("requires an image description when a history photo is set", () => {
    fail(
      () => parseAboutSetting({ ...emptyAboutSetting(), historyImageMediaId: UUID_1, historyImageAlt: "" }),
      /คำอธิบายภาพประวัติความเป็นมา/,
    );
  });

  it("rejects malformed media ids, empty required items, and lists over the limit", () => {
    fail(() => parseAboutSetting({ ...emptyAboutSetting(), heroBannerMediaId: "../bad" }), /ภาพส่วนหัว/);
    fail(() => parseAboutSetting({ ...emptyAboutSetting(), timeline: [{ year: "", description: "ก" }] }), /ปี พ\.ศ\./);
    fail(() => parseAboutSetting({ ...emptyAboutSetting(), committees: [{ title: "", members: [] }] }), /ชื่อชุดคณะกรรมการ/);
    fail(
      () => parseAboutSetting({ ...emptyAboutSetting(), committees: [{ title: "ชุด 1", members: [{ name: "", role: "" }] }] }),
      /ชื่อ-สกุล/,
    );
    fail(() => parseAboutSetting({ ...emptyAboutSetting(), documents: [{ title: "ใบอนุญาต", mediaId: "" }] }), /ภาพเอกสาร/);
    const tooManyTimeline = Array.from({ length: ABOUT_LIMITS.timeline + 1 }, (_, i) => ({ year: `${i}`, description: "ก" }));
    fail(() => parseAboutSetting({ ...emptyAboutSetting(), timeline: tooManyTimeline }), /ไทม์ไลน์/);
  });
});

describe("parsePersonLines", () => {
  it("parses name-and-role lines separated by | and skips empty lines", () => {
    expect(parsePersonLines("สมชาย ใจดี | รองประธาน\n\nสมหญิง รักดี\n  | ตำแหน่งว่าง")).toEqual([
      { name: "สมชาย ใจดี", role: "รองประธาน" },
      { name: "สมหญิง รักดี", role: "" },
    ]);
  });
});

describe("coerceLegacyAbout", () => {
  it("migrates legacy flat fields into structured committees, directories, and documents", () => {
    const migrated = coerceLegacyAbout({
      history: "ประวัติเดิม",
      vision: "วิสัยทัศน์เดิม",
      mission: ["พันธกิจ 1"],
      board: "นาย ก | ประธาน\nนาย ข",
      team: "เจ้าหน้าที่ 1",
      licenseMediaId: UUID_1,
      deedMediaId: UUID_2,
    });

    expect(migrated).not.toBeNull();
    expect(migrated?.history).toBe("ประวัติเดิม");
    expect(migrated?.committees).toEqual([
      {
        title: "คณะกรรมการ",
        members: [
          { name: "นาย ก", role: "ประธาน" },
          { name: "นาย ข", role: "" },
        ],
      },
    ]);
    expect(migrated?.directories).toEqual([
      {
        title: "ทีมงาน",
        summary: "",
        icon: "users",
        members: [{ name: "เจ้าหน้าที่ 1", role: "" }],
      },
    ]);
    expect(migrated?.documents).toEqual([
      { title: "ใบอนุญาตจัดตั้ง", mediaId: UUID_1 },
      { title: "โฉนดที่ดิน", mediaId: UUID_2 },
    ]);
  });

  it("ignores legacy non-UUID license text and returns null for malformed values", () => {
    const old = coerceLegacyAbout({ history: "ก", license: "เลขทะเบียนเก่า" });
    expect(old?.documents).toEqual([]);
    expect(coerceLegacyAbout({ history: 999 })).toBeNull();
    expect(coerceLegacyAbout(null)).toBeNull();
  });
});

describe("extractAboutMediaIds", () => {
  it("collects every unique media id across hero, history, and documents", () => {
    const ids = extractAboutMediaIds({
      ...emptyAboutSetting(),
      heroBannerMediaId: UUID_1,
      historyImageMediaId: UUID_2,
      historyImageAlt: "ศาลเจ้า",
      documents: [
        { title: "ใบที่ 1", mediaId: UUID_3 },
        { title: "ใบที่ 2", mediaId: UUID_1 },
      ],
    });
    expect(ids).toEqual([UUID_1, UUID_2, UUID_3]);
    expect(extractAboutMediaIds(null)).toEqual([]);
  });
});
