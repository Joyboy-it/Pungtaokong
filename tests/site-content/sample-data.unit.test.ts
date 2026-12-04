import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseContent, parseSetting } from "@/modules/site-content/internal/parse";
import { sniffImage } from "@/modules/site-content/internal/sniff";
import { SETTING_KEYS } from "@/modules/site-content/kinds";
import { readFileSync } from "node:fs";
import { CONTENT, SAMPLE_KINDS, SETTINGS, imageFiles, resolveImages } from "../../scripts/seed-site-sample/data";

const IMAGE_DIR = path.join(__dirname, "../../scripts/seed-site-sample/images");
const FAKE_IDS = Object.fromEntries(imageFiles().map((file, i) => [file, `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`]));

describe("sample site data", () => {
  it("has a value for every setting card and passes the same checks as the form", () => {
    expect(Object.keys(SETTINGS).sort()).toEqual([...SETTING_KEYS].sort());
    for (const key of SETTING_KEYS) {
      expect(() => parseSetting(key, resolveImages(SETTINGS[key], FAKE_IDS)), key).not.toThrow();
    }
  });

  it("has the agreed number of items per kind and each passes the form checks", () => {
    const counts = { projects: 5, news: 6, testimonials: 5, sponsors: 5 };
    for (const kind of SAMPLE_KINDS) {
      expect(CONTENT[kind].length, kind).toBe(counts[kind]);
      for (const item of CONTENT[kind]) {
        expect(() => parseContent(kind, resolveImages(item.values, FAKE_IDS)), `${kind}: ${item.label}`).not.toThrow();
      }
    }
  });

  it("keeps projects consistent: finished projects are 100%, ongoing ones are below 100%", () => {
    for (const { label, values } of CONTENT.projects) {
      const progress = Number(values.progress);
      if (values.projectState === "done") expect(progress, label).toBe(100);
      else expect(progress, label).toBeLessThan(100);
    }
  });

  it("describes the hero image for screen readers and marks sample people and accounts as made up", () => {
    expect(SETTINGS.hero.imageAlt.length).toBeGreaterThan(10);
    for (const t of CONTENT.testimonials) expect(t.values.consentNote).toContain("สมมติ");
    expect(SETTINGS.donate.note).toContain("สมมติ");
  });

  it("does not leave an unresolved image reference", () => {
    expect(() => resolveImages({ imageMediaId: "@missing.png" }, FAKE_IDS)).toThrow(/missing\.png/);
  });

  it("ships every referenced image as a small valid image file", () => {
    for (const file of imageFiles()) {
      const full = path.join(IMAGE_DIR, file);
      expect(existsSync(full), file).toBe(true);
      expect(statSync(full).size, file).toBeLessThan(5 * 1024 * 1024);
      expect(sniffImage(new Uint8Array(readFileSync(full))), file).not.toBeNull();
    }
  });
});
