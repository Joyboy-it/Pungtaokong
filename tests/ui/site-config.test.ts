import { describe, expect, it } from "vitest";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { ABOUT, CONTACT, FOUNDATION_NAME, HERO, NOTICE, STATS, TAGLINE } from "@/app/(public)/(site)/content";

const NOTICE_SETTING = { enabled: true, text: "x", linkLabel: "y", linkHref: "/donate", showUntil: null } as const;
const HERO_SETTING = {
  heading: "h",
  lead: "l",
  imageMediaId: null,
  imageAlt: "",
  primaryLabel: "บริจาคเลย",
} as const;

describe("resolveConfig", () => {
  it("falls back to the sample text for every card that was never published", () => {
    const config = resolveConfig({});
    expect(config.notice).toEqual(NOTICE);
    expect(config.hero.heading).toBe(HERO.heading);
    expect(config.hero.uploaded).toBe(false);
    expect(config.hero.primaryLabel).toBe(HERO.primaryLabel);
    expect(config.stats).toEqual(STATS);
    expect(config.contact).toEqual(CONTACT);
    expect(config.about).toEqual(ABOUT);
  });

  it("uses a published card as it is, including fields left empty on purpose", () => {
    const config = resolveConfig({
      contact: { address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "", mapUrl: null },
      stats: { items: [] },
    });
    expect(config.contact).toEqual({ address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "", mapUrl: null });
    expect(config.stats).toEqual([]);
  });

  it("turns the notice off when the foundation disabled it", () => {
    expect(resolveConfig({ notice: { ...NOTICE_SETTING, enabled: false } }).notice).toBeNull();
    expect(resolveConfig({ notice: NOTICE_SETTING }).notice).toEqual({ text: "x", linkLabel: "y", href: "/donate", showUntil: null });
  });

  it("carries the notice link target and end date", () => {
    const { notice } = resolveConfig({ notice: { ...NOTICE_SETTING, linkHref: "/news", showUntil: "2026-12-31" } });
    expect(notice).toEqual({ text: "x", linkLabel: "y", href: "/news", showUntil: "2026-12-31" });
  });

  it("shows the default Facebook page until the card is published, and turns it off when disabled", () => {
    expect(resolveConfig({}).facebook).toEqual({ heading: "ติดตามข่าวสารทาง Facebook", pageUrl: "https://www.facebook.com/profile.php?id=61597256122892" });
    const own = { enabled: true, pageUrl: "https://www.facebook.com/foundation", heading: "ข่าวจากเพจ" };
    expect(resolveConfig({ facebook: own }).facebook).toEqual({ heading: "ข่าวจากเพจ", pageUrl: "https://www.facebook.com/foundation" });
    expect(resolveConfig({ facebook: { ...own, enabled: false } }).facebook).toBeNull();
  });

  it("points an uploaded home-band image at the public media route and leaves it empty until one is published", () => {
    expect(resolveConfig({}).homeBand).toEqual({ imageSrc: "", imageAlt: "" });
    const id = "55555555-5555-4555-8555-555555555555";
    expect(resolveConfig({ homeBand: { imageMediaId: id, imageAlt: "ฉากหลัง" } }).homeBand).toEqual({
      imageSrc: `/media/${id}`,
      imageAlt: "ฉากหลัง",
    });
  });

  it("points an uploaded hero image at the public media route", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const { hero } = resolveConfig({ hero: { ...HERO_SETTING, imageMediaId: id, imageAlt: "a" } });
    expect(hero).toEqual({
      heading: "h",
      lead: "l",
      imageSrc: `/media/${id}`,
      imageAlt: "a",
      uploaded: true,
      primaryLabel: "บริจาคเลย",
    });
  });

  it("points the image at the staff media route for a preview, which can show draft images", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const { hero } = resolveConfig({ hero: { ...HERO_SETTING, imageMediaId: id, imageAlt: "a" } }, { mediaBase: "/app/site/media" });
    expect(hero.imageSrc).toBe(`/app/site/media/${id}`);
  });

  it("uses the original name and tagline with no logo until the identity card is published", () => {
    expect(resolveConfig({}).identity).toEqual({ name: FOUNDATION_NAME, tagline: TAGLINE, logoSrc: "" });
  });

  it("uses the published name, tagline and logo, falling back to the original tagline when it is empty", () => {
    const id = "44444444-4444-4444-8444-444444444444";
    const identity = { name: "มูลนิธิตัวอย่าง", tagline: "", logoMediaId: id };
    expect(resolveConfig({ identity }).identity).toEqual({ name: "มูลนิธิตัวอย่าง", tagline: TAGLINE, logoSrc: `/media/${id}` });
    expect(resolveConfig({ identity: { ...identity, tagline: "ช่วยเหลือ", logoMediaId: null } }).identity).toEqual({
      name: "มูลนิธิตัวอย่าง",
      tagline: "ช่วยเหลือ",
      logoSrc: "",
    });
    expect(resolveConfig({ identity }, { mediaBase: "/app/site/media" }).identity.logoSrc).toBe(`/app/site/media/${id}`);
  });

  it("uses the hero button text from the settings", () => {
    const { hero } = resolveConfig({ hero: { ...HERO_SETTING, primaryLabel: "ช่วยเลย" } });
    expect(hero).toMatchObject({ primaryLabel: "ช่วยเลย" });
  });
});
