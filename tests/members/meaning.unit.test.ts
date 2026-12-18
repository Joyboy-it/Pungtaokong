import { describe, expect, it } from "vitest";
import { numberMeaning, numberMeaningLong } from "@/modules/members";

describe("numberMeaning", () => {
  it("reads a single digit and a pair", () => {
    expect(numberMeaning("8")).toBe("ร่ำรวย");
    expect(numberMeaning("4")).toBe("ไม่มงคล");
    expect(numberMeaning("28")).toBe("ง่ายแล้วร่ำรวย");
  });

  it("uses the familiar phrase for a well-known number", () => {
    expect(numberMeaning("168")).toBe("รวยตลอดทาง");
    expect(numberMeaning("520")).toBe("ฉันรักเธอ");
  });

  it("intensifies a repeated digit and keeps a longer number short", () => {
    expect(numberMeaning("88")).toBe("ร่ำรวยมาก");
    expect(numberMeaning("99")).toBe("ยืนยาวมาก");
    expect(numberMeaning("123")).toBe("ผู้นำ · ง่าย · งอกงาม");
    expect(numberMeaning("123456")).toBe("ลงท้ายด้วยตัวฉันแล้วราบรื่น");
  });

  it("reads a legacy code with leading zeros as the same number", () => {
    expect(numberMeaning("0099")).toBe(numberMeaning("99"));
    expect(numberMeaning("abc")).toBe("");
  });

  it("explains the same number in a longer note", () => {
    expect(numberMeaningLong("8")).toContain("ทรัพย์และความก้าวหน้า");
    expect(numberMeaningLong("28")).toContain("ง่ายแล้วร่ำรวย");
    expect(numberMeaningLong("28")).toContain("หลัก 2");
    expect(numberMeaningLong("28")).toContain("หลัก 8");
    expect(numberMeaningLong("168")).toContain("รวยตลอดทาง");
    expect(numberMeaningLong("88").length).toBeGreaterThan(numberMeaning("88").length);
    expect(numberMeaningLong("0099")).toBe(numberMeaningLong("99"));
    expect(numberMeaningLong("abc")).toBe("");
  });
});
