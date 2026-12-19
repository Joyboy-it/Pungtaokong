import { describe, expect, it } from "vitest";
import { buildLineOrderLink, buildLineOrderMessage, formatThbPrice } from "@/modules/site-content/line-order";

describe("formatThbPrice", () => {
  it("formats integer and decimal strings with commas and two decimal places without floats", () => {
    expect(formatThbPrice("0")).toBe("0.00");
    expect(formatThbPrice("350")).toBe("350.00");
    expect(formatThbPrice("1250.5")).toBe("1,250.50");
    expect(formatThbPrice("999999999999.99")).toBe("999,999,999,999.99");
  });
});

describe("buildLineOrderMessage", () => {
  it("includes title, sku when present, formatted price and optional url", () => {
    expect(buildLineOrderMessage({ title: "แก้วเก็บอุณหภูมิ", sku: "SJ-001", price: "350.00" })).toBe(
      "สนใจสั่งซื้อสินค้า: แก้วเก็บอุณหภูมิ (รหัส SJ-001) ราคา 350.00 บาท",
    );
    expect(buildLineOrderMessage({ title: "ถุงผ้า", sku: null, price: "250.00" }, "inquiry")).toBe(
      "สอบถามสินค้า: ถุงผ้า ราคา 250.00 บาท",
    );
  });
});

describe("buildLineOrderLink", () => {
  const product = { title: "แก้วเก็บอุณหภูมิ", sku: "SJ-001", price: "1250.00" };

  it("builds a prefilled oaMessage link when configured with an @ID", () => {
    const link = buildLineOrderLink("@pungtaokong", product);
    expect(link).not.toBeNull();
    expect(link?.isDirectMessage).toBe(true);
    expect(link?.href.startsWith("https://line.me/R/oaMessage/%40pungtaokong/?")).toBe(true);
    expect(decodeURIComponent(link!.href)).toContain("สนใจสั่งซื้อสินค้า: แก้วเก็บอุณหภูมิ (รหัส SJ-001) ราคา 1,250.00 บาท");
  });

  it("extracts @ID from line.me profile URLs", () => {
    const link = buildLineOrderLink("https://line.me/R/ti/p/@pungtaokong", product);
    expect(link?.isDirectMessage).toBe(true);
    expect(link?.href.startsWith("https://line.me/R/oaMessage/%40pungtaokong/?")).toBe(true);
  });

  it("accepts a lin.ee short link as a direct LINE link", () => {
    const link = buildLineOrderLink("https://lin.ee/abc1234", product);
    expect(link).toEqual({
      href: "https://lin.ee/abc1234",
      isDirectMessage: false,
      message: "สนใจสั่งซื้อสินค้า: แก้วเก็บอุณหภูมิ (รหัส SJ-001) ราคา 1,250.00 บาท",
    });
  });

  it("returns null for blank, placeholder or unsafe values", () => {
    expect(buildLineOrderLink("", product)).toBeNull();
    expect(buildLineOrderLink("ยังไม่ได้ตั้งค่า LINE OA", product)).toBeNull();
    expect(buildLineOrderLink("javascript:alert(1)", product)).toBeNull();
    expect(buildLineOrderLink("https://evil.example/@pungtaokong", product)).toBeNull();
    expect(buildLineOrderLink("http://lin.ee/abc", product)).toBeNull();
  });
});
