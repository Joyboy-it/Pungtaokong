import { describe, expect, it } from "vitest";
import { bangkokDate, bangkokYear } from "@/lib/time";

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
