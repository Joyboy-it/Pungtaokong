import { describe, expect, it } from "vitest";
import { resolveConfig } from "@/app/(public)/(site)/config";
import { ABOUT, CONTACT, HERO, NOTICE, STATS } from "@/app/(public)/(site)/content";

describe("resolveConfig", () => {
  it("falls back to the sample text for every card that was never published", () => {
    const config = resolveConfig({});
    expect(config.notice).toEqual(NOTICE);
    expect(config.hero.heading).toBe(HERO.heading);
    expect(config.hero.uploaded).toBe(false);
    expect(config.stats).toEqual(STATS);
    expect(config.contact).toEqual(CONTACT);
    expect(config.about).toEqual(ABOUT);
  });

  it("uses a published card as it is, including fields left empty on purpose", () => {
    const config = resolveConfig({
      contact: { address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "" },
      stats: { items: [] },
    });
    expect(config.contact).toEqual({ address: "", phone: "02-111-1111", email: "", hours: "", lineOa: "" });
    expect(config.stats).toEqual([]);
  });

  it("turns the notice off when the foundation disabled it", () => {
    expect(resolveConfig({ notice: { enabled: false, text: "x", linkLabel: "" } }).notice).toBeNull();
    expect(resolveConfig({ notice: { enabled: true, text: "x", linkLabel: "y" } }).notice).toEqual({ text: "x", linkLabel: "y" });
  });

  it("points an uploaded hero image at the public media route", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const { hero } = resolveConfig({ hero: { heading: "h", lead: "l", imageMediaId: id, imageAlt: "a" } });
    expect(hero).toEqual({ heading: "h", lead: "l", imageSrc: `/media/${id}`, imageAlt: "a", uploaded: true });
  });
});
