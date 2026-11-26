import { describe, expect, it } from "vitest";
import { bangkokDate, bangkokYear, formatThaiDate } from "@/lib/time";

describe("bangkokYear", () => {
  it("is still the old year one second before midnight in Bangkok", () => {
    expect(bangkokYear(new Date("2026-12-31T16:59:59Z"))).toBe(2026);
  });

  it("is the new year at midnight in Bangkok", () => {
    expect(bangkokYear(new Date("2026-12-31T17:00:00Z"))).toBe(2027);
  });
});

describe("bangkokDate", () => {
  it("formats as YYYY-MM-DD in Bangkok time", () => {
    expect(bangkokDate(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
    expect(bangkokDate(new Date("2026-11-26T01:00:00Z"))).toBe("2026-11-26");
  });
});

describe("formatThaiDate", () => {
  it("renders the day, abbreviated month and Buddhist year", () => {
    expect(formatThaiDate(new Date("2026-11-26T05:00:00Z"))).toBe("26 พ.ย. 2569");
  });

  it("uses Bangkok time: 17:30 UTC on 31 December is 1 January of the next year", () => {
    expect(formatThaiDate(new Date("2026-12-31T17:30:00Z"))).toBe("1 ม.ค. 2570");
  });
});
