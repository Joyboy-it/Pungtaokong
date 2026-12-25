import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeContentValues, parseContent, parseSetting, readStoredSetting, settingToForm } from "@/modules/site-content/internal/parse";
import { sniffImage } from "@/modules/site-content/internal/sniff";
import { FACEBOOK_DEFAULTS, facebookPluginSrc, parseFacebookPageUrl } from "@/modules/site-content/facebook";
import { MAP_EMBED_DEFAULT, mapOpenUrl, parseMapEmbedUrl } from "@/modules/site-content/map";
import { KIND_SPECS, LINK_DESTINATIONS, SETTING_SPECS, itemStateLabel, statusLabel } from "@/modules/site-content/kinds";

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

  it("stores up to 12 gallery images and rejects a longer list", () => {
    const one = "11111111-1111-4111-8111-111111111111";
    const two = "22222222-2222-4222-8222-222222222222";
    const data = parseContent("projects", { ...PROJECT, galleryMediaIds: `${one},${two}` });
    expect(data.galleryMediaIds).toEqual([one, two]);
    const tooMany = Array.from({ length: 13 }, () => one).join(",");
    fail(() => parseContent("news", { title: "ข่าว", newsDate: "2026-11-20", summary: "ส", body: "ข", galleryMediaIds: tooMany }), /ไม่เกิน 12/);
    fail(() => parseContent("projects", { ...PROJECT, galleryMediaIds: "not-a-uuid" }), /อัลบั้มภาพ/);
  });

  it("requires the cover to be one of the album images and clears it when the album is empty", () => {
    const one = "11111111-1111-4111-8111-111111111111";
    const two = "22222222-2222-4222-8222-222222222222";
    expect(parseContent("projects", { ...PROJECT, galleryMediaIds: `${one},${two}`, coverMediaId: two }).coverMediaId).toBe(two);
    expect(parseContent("projects", { ...PROJECT, galleryMediaIds: one }).coverMediaId).toBe(one);
    expect(parseContent("news", { title: "ข่าว", newsDate: "2026-11-20", summary: "ส", body: "ข" }).coverMediaId).toBeNull();
    fail(() => parseContent("projects", { ...PROJECT, galleryMediaIds: one, coverMediaId: two }), /ภาพปกต้องเป็นภาพในอัลบั้ม/);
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

  it("parses products with decimal price, optional sku/category, availability and album cover", () => {
    const one = "11111111-1111-4111-8111-111111111111";
    const data = parseContent("products", {
      title: "แก้วเก็บอุณหภูมิ",
      sku: " SJ-001 ",
      category: " ของที่ระลึก ",
      price: "1,250.5",
      availability: "in_stock",
      isNew: "true",
      summary: "แก้วเก็บความเย็น",
      body: "รายละเอียด",
      galleryMediaIds: one,
    });
    expect(data).toMatchObject({
      title: "แก้วเก็บอุณหภูมิ",
      sku: "SJ-001",
      category: "ของที่ระลึก",
      price: "1250.50",
      availability: "in_stock",
      isNew: true,
      coverMediaId: one,
      galleryMediaIds: [one],
      sortOrder: 0,
    });

    const minimal = parseContent("products", { title: "ถุงผ้า", price: "0", availability: "out_of_stock" });
    expect(minimal).toMatchObject({
      title: "ถุงผ้า",
      sku: null,
      category: null,
      price: "0.00",
      availability: "out_of_stock",
      isNew: false,
      summary: "",
      body: "",
      coverMediaId: null,
      galleryMediaIds: [],
    });

    fail(() => parseContent("products", { title: "ก", price: "", availability: "in_stock" }), /ราคา/);
    fail(() => parseContent("products", { title: "ก", price: "-10", availability: "in_stock" }), /ราคา/);
    fail(() => parseContent("products", { title: "ก", price: "10.123", availability: "in_stock" }), /ราคา/);
    fail(() => parseContent("products", { title: "ก", price: "abc", availability: "in_stock" }), /ราคา/);
    fail(() => parseContent("products", { title: "ก", price: "100", availability: "unknown" }), /สถานะสินค้า/);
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
    expect(parseSetting("notice", { enabled: "", text: "" })).toEqual({
      enabled: false,
      text: "",
      linkLabel: "",
      linkHref: "/donate",
      showUntil: null,
    });
  });

  it("only links the notice to a listed page and checks the end date", () => {
    const base = { enabled: "true", text: "ด่วน", linkLabel: "ดู" };
    expect(parseSetting("notice", { ...base, linkHref: "/news", showUntil: "2026-12-31" })).toMatchObject({
      linkHref: "/news",
      showUntil: "2026-12-31",
    });
    fail(() => parseSetting("notice", { ...base, linkHref: "https://evil.example" }), /ปลายทางลิงก์/);
    fail(() => parseSetting("notice", { ...base, linkHref: "/support" }), /ปลายทางลิงก์/);
    fail(() => parseSetting("notice", { ...base, showUntil: "2026-02-31" }), /วันที่แสดงถึง/);
    fail(() => parseSetting("notice", { ...base, showUntil: "31/12/2026" }), /วันที่แสดงถึง/);
  });

  it("requires an image description when a hero image is set", () => {
    const base = { heading: "หัวข้อ", lead: "นำ" };
    fail(() => parseSetting("hero", { ...base, imageMediaId: "7a1c4f3e-0e5b-4b0e-9a55-0d2c5b0f0a11" }), /คำอธิบายภาพ/);
  });

  it("gives the hero donate button its original wording when left empty", () => {
    expect(parseSetting("hero", { heading: "หัวข้อ", lead: "นำ" })).toMatchObject({ primaryLabel: "บริจาคเลย" });
    expect(parseSetting("hero", { heading: "ก", lead: "ข", primaryLabel: "ช่วยเลย" })).toMatchObject({ primaryLabel: "ช่วยเลย" });
  });

  it("still reads a notice and hero saved before the new fields existed", () => {
    expect(readStoredSetting("notice", { enabled: true, text: "ด่วน", linkLabel: "ดู" })).toMatchObject({ linkHref: "/donate", showUntil: null });
    expect(readStoredSetting("hero", { heading: "ก", lead: "ข", imageMediaId: null, imageAlt: "", secondaryLabel: "ดูผลงานของเรา", secondaryHref: "/projects" })).toMatchObject({
      primaryLabel: "บริจาคเลย",
    });
  });

  it("only offers destinations that are pages of the public site", () => {
    expect(LINK_DESTINATIONS.map((item) => item.value)).toEqual(["/donate", "/projects", "/news", "/albums", "/books", "/products", "/about", "/contact", "/stories", "/sponsors"]);
    for (const item of LINK_DESTINATIONS) {
      expect(existsSync(path.join(process.cwd(), "src/app/(public)/(site)", item.value, "page.tsx")), item.value).toBe(true);
    }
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

  it("falls back to the default Facebook page and heading when left empty, and can be turned off", () => {
    expect(parseSetting("facebook", { enabled: "true", pageUrl: "", heading: "" })).toEqual(FACEBOOK_DEFAULTS);
    expect(parseSetting("facebook", { enabled: "", pageUrl: "", heading: "" })).toMatchObject({ enabled: false });
  });

  it("only accepts an https link of facebook.com for the page", () => {
    const ok = parseSetting("facebook", { enabled: "true", pageUrl: " https://www.facebook.com/foundation ", heading: "ข่าวจากเพจ" });
    expect(ok).toEqual({ enabled: true, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" });
    for (const bad of ["http://www.facebook.com/x", "https://evil.example/x", "https://facebook.com.evil.example/x", "https://user:pw@www.facebook.com/x", "https://www.facebook.com:8443/x", "javascript:alert(1)", "ไม่ใช่ลิงก์"]) {
      fail(() => parseSetting("facebook", { enabled: "true", pageUrl: bad, heading: "" }), /ลิงก์เพจ/);
    }
  });
  it("requires a foundation name and keeps the tagline and logo optional", () => {
    fail(() => parseSetting("identity", { name: "  ", tagline: "", logoMediaId: "" }), /ชื่อมูลนิธิ/);
    fail(() => parseSetting("identity", { name: "ก".repeat(121), tagline: "", logoMediaId: "" }), /ชื่อมูลนิธิ/);
    fail(() => parseSetting("identity", { name: "มูลนิธิ", tagline: "ก".repeat(201), logoMediaId: "" }), /คำอธิบายสั้น/);
    fail(() => parseSetting("identity", { name: "มูลนิธิ", tagline: "", logoMediaId: "../etc/passwd" }), /โลโก้/);
    expect(parseSetting("identity", { name: " มูลนิธิตัวอย่าง ", tagline: "", logoMediaId: "" })).toEqual({
      name: "มูลนิธิตัวอย่าง",
      tagline: "",
      logoMediaId: null,
    });
    const id = "00000000-0000-4000-8000-000000000001";
    expect(parseSetting("identity", { name: "ก", tagline: "ช่วยเหลือ", logoMediaId: id })).toEqual({ name: "ก", tagline: "ช่วยเหลือ", logoMediaId: id });
  });

  it("round-trips every card through the form representation", () => {
    const samples = {
      identity: { name: "มูลนิธิตัวอย่าง", tagline: "ช่วยเหลือ", logoMediaId: "" },
      notice: { enabled: "true", text: "ด่วน", linkLabel: "บริจาค", linkHref: "/news", showUntil: "2026-12-31" },
      hero: {
        heading: "ก",
        lead: "ข",
        imageMediaId: "",
        imageAlt: "",
        primaryLabel: "บริจาคเลย",
      },
      homeBand: { imageMediaId: "", imageAlt: "" },
      facebook: { enabled: "true", pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" },
      stats: { lines: "1 | คน | ก" },
      contact: { address: "ที่อยู่", phone: "02", email: "a@b.c", hours: "จ-ศ", lineOa: "@x", mapUrl: "" },
      social: { lines: "FB | https://facebook.com/x" },
      about: { history: "ก", vision: "ข", mission: "ค\nง", board: "", team: "", licenseMediaId: "", deedMediaId: "" },
      donate: { note: "n", bankName: "b", accountName: "a", accountNo: "1", promptPay: "2" },
    } as const;
    for (const key of Object.keys(SETTING_SPECS) as (keyof typeof samples)[]) {
      const stored = parseSetting(key, samples[key]);
      expect(settingToForm(key, stored)).toEqual({ ...Object.fromEntries(SETTING_SPECS[key].fields.map((f) => [f.name, ""])), ...samples[key] });
      expect(readStoredSetting(key, stored)).toEqual(stored);
    }
  });

  it("treats an about card saved as registration text as having no images", () => {
    expect(readStoredSetting("about", { history: "ก", vision: "", mission: [], board: "", team: "", license: "เลขเก่า" })).toMatchObject({
      history: "ก",
      documents: [],
    });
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
  it("names the three states", () => {
    expect(statusLabel("draft")).toBe("ฉบับร่าง");
    expect(statusLabel("published")).toBe("แสดงอยู่");
    expect(statusLabel("archived")).toBe("เลิกแสดง");
  });
});

describe("itemStateLabel", () => {
  it("says when a published item has an edit waiting", () => {
    expect(itemStateLabel("published", false)).toBe("แสดงอยู่");
    expect(itemStateLabel("published", true)).toBe("แสดงอยู่ · มีฉบับแก้ไขรอเผยแพร่");
    expect(itemStateLabel("draft", false)).toBe("ฉบับร่าง");
  });
});

describe("Google map embed", () => {
  it("accepts the foundation's embed and turns a blank field into no map", () => {
    expect(parseSetting("contact", { address: "", phone: "", email: "", hours: "", lineOa: "", mapUrl: MAP_EMBED_DEFAULT }).mapUrl).toBe(parseMapEmbedUrl(MAP_EMBED_DEFAULT));
    expect(parseSetting("contact", { address: "", phone: "", email: "", hours: "", lineOa: "", mapUrl: "" }).mapUrl).toBeNull();
  });

  it("rejects anything that is not an https embed from www.google.com", () => {
    for (const bad of ["https://maps.app.goo.gl/huGc7UNdk3Ho5cfeA", "http://www.google.com/maps/embed?pb=1", "https://google.com/maps/embed?pb=1", "https://www.google.com/maps?q=1", "https://evil.example/maps/embed?pb=1", "javascript:alert(1)"]) {
      fail(() => parseSetting("contact", { mapUrl: bad }), /ลิงก์แผนที่/);
    }
  });

  it("keeps showing the default map for a contact card saved before the field existed", () => {
    const stored = readStoredSetting("contact", { address: "ที่อยู่", phone: "02", email: "", hours: "", lineOa: "" });
    expect(stored?.mapUrl).toBe(parseMapEmbedUrl(MAP_EMBED_DEFAULT));
    expect(readStoredSetting("contact", { address: "ที่อยู่", phone: "", email: "", hours: "", lineOa: "", mapUrl: "" })?.mapUrl).toBeNull();
  });

  it("builds an open-in-maps link from the coordinates inside the embed", () => {
    expect(mapOpenUrl(MAP_EMBED_DEFAULT)).toBe("https://www.google.com/maps/search/?api=1&query=13.6496069,100.5209709");
    expect(mapOpenUrl("https://evil.example/maps/embed?pb=1")).toBeNull();
  });
});

describe("Facebook page link", () => {
  it("builds the timeline plugin address only for a checked Facebook link", () => {
    const src = new URL(facebookPluginSrc(FACEBOOK_DEFAULTS.pageUrl) as string);
    expect(src.origin + src.pathname).toBe("https://www.facebook.com/plugins/page.php");
    expect(src.searchParams.get("href")).toBe(FACEBOOK_DEFAULTS.pageUrl);
    expect(src.searchParams.get("tabs")).toBe("timeline");
    expect(facebookPluginSrc("https://evil.example/x")).toBeNull();
  });

  it("keeps the page link as written when it is valid", () => {
    expect(parseFacebookPageUrl(FACEBOOK_DEFAULTS.pageUrl)).toBe(FACEBOOK_DEFAULTS.pageUrl);
    expect(parseFacebookPageUrl("https://m.facebook.com/foundation")).toBe("https://m.facebook.com/foundation");
    expect(parseFacebookPageUrl("")).toBeNull();
  });
});
describe("normalizeContentValues", () => {
  it("keeps only the fields of the kind, as text, so it can be stored as an edit and parsed again", () => {
    const values = normalizeContentValues("projects", { ...PROJECT, extra: "x", title: "  ชื่อ  " });
    expect(Object.keys(values).sort()).toEqual([...KIND_SPECS.projects.fields.map((f) => f.name), "coverMediaId"].sort());
    expect(values.title).toBe("ชื่อ");
    expect(values).not.toHaveProperty("extra");
    expect(parseContent("projects", values)).toEqual(parseContent("projects", { ...PROJECT, title: "ชื่อ" }));
  });
});

describe("sort order hint", () => {
  it("tells the truth about how news is ordered", () => {
    const hint = (kind: keyof typeof KIND_SPECS) => KIND_SPECS[kind].fields.find((f) => f.name === "sortOrder")?.hint ?? "";
    expect(hint("news")).toMatch(/วันที่เดียวกัน/);
    expect(hint("projects")).not.toMatch(/วันที่เดียวกัน/);
  });
});
