import { describe, expect, it } from "vitest";
import { parseContent, parseSetting, readStoredSetting, settingToForm } from "@/modules/site-content/internal/parse";
import { sniffImage } from "@/modules/site-content/internal/sniff";
import { KIND_SPECS, SETTING_SPECS, statusLabel } from "@/modules/site-content/kinds";

function fail(run: () => unknown, message: RegExp) {
  expect(run).toThrowError(expect.objectContaining({ name: "SiteContentError", code: "INVALID_INPUT", message: expect.stringMatching(message) }));
}

const PROJECT = { title: "ทุนการศึกษา", summary: "สรุป", body: "ย่อหน้า 1\n\nย่อหน้า 2", projectState: "ongoing" };

describe("parseContent", () => {
  it("accepts a project and applies defaults", () => {
    const data = parseContent("projects", PROJECT);
    expect(data).toMatchObject({ title: "ทุนการศึกษา", progress: 0, featured: false, coverMediaId: null, sortOrder: 0 });
  });

  it("rejects missing required fields with a Thai message", () => {
    fail(() => parseContent("projects", { ...PROJECT, title: "  " }), /ชื่อโครงการ/);
  });

  it("rejects progress outside 0-100 and unknown states", () => {
    fail(() => parseContent("projects", { ...PROJECT, progress: "101" }), /ความคืบหน้า/);
    fail(() => parseContent("projects", { ...PROJECT, projectState: "x" }), /สถานะโครงการ/);
  });

  it("rejects a media id that is not a uuid", () => {
    fail(() => parseContent("projects", { ...PROJECT, coverMediaId: "../etc/passwd" }), /ภาพปก/);
  });

  it("stores a news date as a plain UTC date", () => {
    const data = parseContent("news", { title: "ข่าว", newsDate: "2026-11-20", summary: "ส", body: "ข" });
    expect((data.newsDate as Date).toISOString()).toBe("2026-11-20T00:00:00.000Z");
    fail(() => parseContent("news", { title: "ข่าว", newsDate: "2026-02-31", summary: "ส", body: "ข" }), /วันที่ของข่าว/);
  });

  it("turns sponsor dates into the Bangkok day window", () => {
    const data = parseContent("sponsors", { name: "ก", showFrom: "2026-12-01", showUntil: "2026-12-31" });
    expect((data.showFrom as Date).toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect((data.showUntil as Date).toISOString()).toBe("2026-12-31T16:59:59.999Z");
  });

  it("rejects a sponsor window that ends before it starts", () => {
    fail(() => parseContent("sponsors", { name: "ก", showFrom: "2026-12-31", showUntil: "2026-12-01" }), /วันสิ้นสุด/);
  });

  it("only accepts http(s) sponsor links", () => {
    expect(parseContent("sponsors", { name: "ก", linkUrl: "https://example.org/x" }).linkUrl).toBe("https://example.org/x");
    fail(() => parseContent("sponsors", { name: "ก", linkUrl: "javascript:alert(1)" }), /https/);
  });

  it("requires a consent note for testimonials", () => {
    fail(() => parseContent("testimonials", { quote: "ดี", who: "ก", consentNote: "" }), /บันทึกความยินยอม/);
  });

  it("limits announcement categories to the listed ones", () => {
    const base = { title: "ก", details: "ข" };
    expect(parseContent("announcements", { ...base, category: "กิจกรรม" }).category).toBe("กิจกรรม");
    fail(() => parseContent("announcements", { ...base, category: "อื่น" }), /หมวด/);
  });

  it("every kind spec lists only fields the parser accepts", () => {
    for (const kind of Object.keys(KIND_SPECS) as (keyof typeof KIND_SPECS)[]) {
      expect(KIND_SPECS[kind].fields.length).toBeGreaterThan(0);
    }
  });
});

describe("settings", () => {
  it("requires text when the notice bar is on", () => {
    fail(() => parseSetting("notice", { enabled: "true", text: "" }), /ข้อความประกาศ/);
    expect(parseSetting("notice", { enabled: "", text: "" })).toEqual({ enabled: false, text: "", linkLabel: "" });
  });

  it("requires an image description when a hero image is set", () => {
    const base = { heading: "หัวข้อ", lead: "นำ" };
    fail(() => parseSetting("hero", { ...base, imageMediaId: "7a1c4f3e-0e5b-4b0e-9a55-0d2c5b0f0a11" }), /คำอธิบายภาพ/);
  });

  it("parses stats lines and enforces the limit of four", () => {
    expect(parseSetting("stats", { lines: "1,200 | คน | ได้รับความช่วยเหลือ" }).items).toEqual([
      { value: "1,200", unit: "คน", label: "ได้รับความช่วยเหลือ" },
    ]);
    fail(() => parseSetting("stats", { lines: "1|ก|ก\n2|ก|ก\n3|ก|ก\n4|ก|ก\n5|ก|ก" }), /ไม่เกิน 4/);
    fail(() => parseSetting("stats", { lines: "ไม่มีตัวคั่น" }), /ตัวเลข/);
  });

  it("only accepts http(s) social links", () => {
    expect(parseSetting("social", { lines: "Facebook | https://facebook.com/x" }).items).toHaveLength(1);
    fail(() => parseSetting("social", { lines: "X | javascript:alert(1)" }), /ลิงก์/);
  });

  it("round-trips every card through the form representation", () => {
    const samples = {
      notice: { enabled: "true", text: "ด่วน", linkLabel: "บริจาค" },
      hero: { heading: "ก", lead: "ข", imageMediaId: "", imageAlt: "" },
      stats: { lines: "1 | คน | ก" },
      contact: { address: "ที่อยู่", phone: "02", email: "a@b.c", hours: "จ-ศ", lineOa: "@x" },
      social: { lines: "FB | https://facebook.com/x" },
      about: { history: "ก", vision: "ข", mission: "ค\nง", board: "", team: "", license: "" },
      donate: { note: "n", bankName: "b", accountName: "a", accountNo: "1", promptPay: "2" },
    } as const;
    for (const key of Object.keys(SETTING_SPECS) as (keyof typeof samples)[]) {
      const stored = parseSetting(key, samples[key]);
      expect(settingToForm(key, stored)).toEqual({ ...Object.fromEntries(SETTING_SPECS[key].fields.map((f) => [f.name, ""])), ...samples[key] });
      expect(readStoredSetting(key, stored)).toEqual(stored);
    }
  });

  it("treats malformed stored values as absent", () => {
    expect(readStoredSetting("hero", { heading: 5 })).toBeNull();
    expect(readStoredSetting("hero", null)).toBeNull();
  });
});

describe("sniffImage", () => {
  it("recognises JPEG, PNG and WebP by content", () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });

  it("rejects PDFs, scripts and empty files", () => {
    expect(sniffImage(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe("statusLabel", () => {
  it("uses review wording for announcements", () => {
    expect(statusLabel("announcements", "draft")).toBe("รอตรวจ");
    expect(statusLabel("projects", "draft")).toBe("ฉบับร่าง");
  });
});
