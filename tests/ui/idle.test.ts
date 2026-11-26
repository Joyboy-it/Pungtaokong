import { describe, expect, it } from "vitest";
import { DEFAULT_IDLE_LIMITS, idleState } from "@/app/(app)/app/idle";

const MIN = 60_000;
const SEC = 1000;

describe("idleState", () => {
  it("is active, warn, then logout at the 13 and 15 minute boundaries", () => {
    const t0 = 1_000_000;
    expect(idleState(t0, t0 + 12 * MIN + 59 * SEC, DEFAULT_IDLE_LIMITS)).toBe("active");
    expect(idleState(t0, t0 + 13 * MIN, DEFAULT_IDLE_LIMITS)).toBe("warn");
    expect(idleState(t0, t0 + 14 * MIN + 59 * SEC, DEFAULT_IDLE_LIMITS)).toBe("warn");
    expect(idleState(t0, t0 + 15 * MIN, DEFAULT_IDLE_LIMITS)).toBe("logout");
  });

  it("starts as active right after activity", () => {
    expect(idleState(5000, 5000, DEFAULT_IDLE_LIMITS)).toBe("active");
  });
});
