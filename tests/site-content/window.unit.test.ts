import { describe, expect, it } from "vitest";
import { bangkokDayOf, windowState } from "@/modules/site-content/kinds";

const at = (iso: string) => new Date(iso);

describe("windowState", () => {
  const from = at("2026-11-30T17:00:00.000Z"); // 1 ธ.ค. 00:00 น. เวลาไทย
  const until = at("2026-12-31T16:59:59.999Z"); // 31 ธ.ค. 23:59:59.999 น. เวลาไทย

  it("is active when no window is set", () => {
    expect(windowState(at("2030-01-01T00:00:00Z"), null, null)).toBe("active");
  });

  it("is upcoming before the start and expired after the end", () => {
    expect(windowState(at("2026-11-30T16:59:59.999Z"), from, until)).toBe("upcoming");
    expect(windowState(at("2027-01-01T00:00:00Z"), from, until)).toBe("expired");
  });

  it("is active on the first and last instant of the window", () => {
    expect(windowState(from, from, until)).toBe("active");
    expect(windowState(until, from, until)).toBe("active");
  });

  it("handles a window with only one end", () => {
    expect(windowState(at("2026-01-01T00:00:00Z"), from, null)).toBe("upcoming");
    expect(windowState(at("2030-01-01T00:00:00Z"), from, null)).toBe("active");
    expect(windowState(at("2030-01-01T00:00:00Z"), null, until)).toBe("expired");
  });
});

describe("bangkokDayOf", () => {
  it("uses the Thai calendar day, not the UTC day", () => {
    expect(bangkokDayOf(at("2026-12-31T16:59:59.999Z"))).toBe("2026-12-31");
    expect(bangkokDayOf(at("2026-12-31T17:00:00.000Z"))).toBe("2027-01-01");
  });
});
