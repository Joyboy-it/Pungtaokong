// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeClock } from "@/app/(app)/app/(guarded)/HomeClock";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("HomeClock", () => {
  it("shows the Bangkok time (UTC+7) and a Buddhist-year date", () => {
    vi.setSystemTime(new Date("2026-11-27T04:18:00Z"));
    const { container } = render(<HomeClock nowIso="2026-11-27T04:18:00Z" language="th" />);
    expect(container.textContent).toContain("11:18");
    expect(container.textContent).toContain("27 พ.ย. 2569");
    expect(container.textContent).toContain("เวลาประเทศไทย");
  });

  it("uses the Bangkok calendar day, not the UTC day, just after local midnight", () => {
    vi.setSystemTime(new Date("2026-11-26T18:30:00Z"));
    const { container } = render(<HomeClock nowIso="2026-11-26T18:30:00Z" language="th" />);
    expect(container.textContent).toContain("01:30");
    expect(container.textContent).toContain("27 พ.ย. 2569");
    expect(container.textContent).not.toContain("26 พ.ย.");
  });

  it("moves to the next minute as time passes", async () => {
    vi.setSystemTime(new Date("2026-11-27T04:18:00Z"));
    const { container } = render(<HomeClock nowIso="2026-11-27T04:18:00Z" language="th" />);
    expect(container.textContent).toContain("11:18");
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(container.textContent).toContain("11:19");
  });

  it("uses a machine-readable time element that is not a live region", () => {
    vi.setSystemTime(new Date("2026-11-27T04:18:00Z"));
    const { container } = render(<HomeClock nowIso="2026-11-27T04:18:00Z" language="th" />);
    const time = container.querySelector("time");
    expect(time).not.toBeNull();
    expect(time?.getAttribute("datetime")).toBeTruthy();
    expect(container.querySelector("[aria-live]")).toBeNull();
  });
});
