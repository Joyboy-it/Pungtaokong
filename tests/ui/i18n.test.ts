import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, isLanguage, moneyUnit, translate } from "@/i18n";
import { resolveDisplayLanguage } from "@/i18n/resolve";

describe("translate", () => {
  it("returns the sentence for that language when it exists", () => {
    expect(translate("th", "language.label")).toBe("ภาษา");
    expect(translate("en", "language.label")).toBe("Language");
    expect(translate("zh-Hant", "language.label")).toBe("語言");
  });

  it("returns the Thai sentence when English or Chinese has no sentence for that key", () => {
    expect(translate("en", "common.thaiFallback")).toBe("ข้อความไทย");
    expect(translate("zh-Hant", "common.thaiFallback")).toBe("ข้อความไทย");
  });
});

describe("formatDate", () => {
  it("uses the Buddhist year in Thai and the Gregorian year in English and Chinese", () => {
    const at = new Date("2026-11-27T04:18:00Z");
    expect(formatDate("th", at)).toBe("27 พ.ย. 2569");
    expect(formatDate("en", at)).toBe("27 Nov 2026");
    expect(formatDate("zh-Hant", at)).toBe("2026年11月27日");
  });

  it("uses the Bangkok calendar day just after local midnight", () => {
    const at = new Date("2026-11-26T17:30:00Z");
    expect(formatDate("th", at)).toBe("27 พ.ย. 2569");
    expect(formatDate("en", at)).toBe("27 Nov 2026");
    expect(formatDate("zh-Hant", at)).toBe("2026年11月27日");
    expect(formatDateTime("th", at)).toBe("27 พ.ย. 2569 00:30");
    expect(formatDateTime("en", at)).toBe("27 Nov 2026 00:30");
    expect(formatDateTime("zh-Hant", at)).toBe("2026年11月27日 00:30");
  });
});

describe("moneyUnit", () => {
  it("names the baht in the display language and leaves the amount alone", () => {
    expect(moneyUnit("th")).toBe("บาท");
    expect(moneyUnit("en")).toBe("baht");
    expect(moneyUnit("zh-Hant")).toBe("泰銖");
  });
});

describe("resolveDisplayLanguage", () => {
  it("uses the account language ahead of the browser cookie", () => {
    expect(resolveDisplayLanguage({ account: "en", cookie: "th" })).toBe("en");
  });

  it("uses a valid cookie when there is no account", () => {
    expect(resolveDisplayLanguage({ cookie: "zh-Hant" })).toBe("zh-Hant");
  });

  it("uses Thai when neither value is a known language", () => {
    expect(resolveDisplayLanguage({ account: "zh-Hans", cookie: "fr" })).toBe("th");
    expect(resolveDisplayLanguage({})).toBe("th");
  });

  it("uses the cookie when the account value is not a known language", () => {
    expect(resolveDisplayLanguage({ account: "zh-Hans", cookie: "en" })).toBe("en");
  });
});

describe("isLanguage", () => {
  it("accepts only Thai, English and Traditional Chinese", () => {
    expect(isLanguage("th")).toBe(true);
    expect(isLanguage("en")).toBe(true);
    expect(isLanguage("zh-Hant")).toBe(true);
    expect(isLanguage("zh-Hans")).toBe(false);
    expect(isLanguage("")).toBe(false);
    expect(isLanguage(undefined)).toBe(false);
  });
});
