import { describe, expect, it } from "vitest";
import { buildLimitRows, rangeStart } from "@/app/(app)/app/(guarded)/settings/limits/limits-form";
import type { LimitInput } from "@/app/(app)/app/(guarded)/settings/limits/limits-form";

const row = (maxAmount: string, minTier = "0", requiredApprovals = "1"): LimitInput => ({ maxAmount, minTier, requiredApprovals });

describe("buildLimitRows", () => {
  it("computes each lower bound from the previous upper bound and leaves the last range open", () => {
    const result = buildLimitRows([row("50,000", "1", "1"), row("", "2", "2")]);
    expect(result).toEqual({
      ok: true,
      rows: [
        { minAmount: "0.00", maxAmount: "50000.00", minTier: 1, requiredApprovals: 1 },
        { minAmount: "50000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
      ],
    });
  });

  it("ignores whatever sits in the last range's upper-bound field", () => {
    const result = buildLimitRows([row("1000"), row("junk")]);
    expect(result.ok).toBe(true);
  });

  it("a single range is 0.00 and up", () => {
    expect(buildLimitRows([row("", "0", "1")])).toEqual({
      ok: true,
      rows: [{ minAmount: "0.00", maxAmount: null, minTier: 0, requiredApprovals: 1 }],
    });
  });

  it("accepts plain, comma-grouped and decimal amounts, keeping cents exact", () => {
    const result = buildLimitRows([row("1,000.50"), row("2000.1"), row("")]);
    expect(result).toMatchObject({
      ok: true,
      rows: [
        { minAmount: "0.00", maxAmount: "1000.50" },
        { minAmount: "1000.51", maxAmount: "2000.10" },
        { minAmount: "2000.11", maxAmount: null },
      ],
    });
  });

  it("rejects bad amounts and reports the range and field", () => {
    for (const bad of ["1.005", "-5", "abc", "1e3", "", "  ", "1,00", "1,0000", "10.", ".5", "0", "0.00", "1 000"]) {
      const result = buildLimitRows([row(bad), row("")]);
      expect(result, JSON.stringify(bad)).toMatchObject({ ok: false, index: 0, field: "maxAmount" });
    }
    expect(buildLimitRows([row("1000"), row("2000"), row("")])).toMatchObject({ ok: true });
    expect(buildLimitRows([row("1000"), row("x"), row("")])).toMatchObject({ ok: false, index: 1, field: "maxAmount" });
  });

  it("rejects an amount too large for numeric(18,2)", () => {
    expect(buildLimitRows([row("10000000000000000"), row("")])).toMatchObject({ ok: false, index: 0, field: "maxAmount" });
    expect(buildLimitRows([row("9999999999999999.99"), row("")])).toMatchObject({ ok: true });
  });

  it("rejects an upper bound that is not above the previous one", () => {
    for (const second of ["1000", "999.99", "1,000.00"]) {
      expect(buildLimitRows([row("1000"), row(second), row("")]), second).toMatchObject({
        ok: false,
        index: 1,
        field: "maxAmount",
      });
    }
    expect(buildLimitRows([row("1000"), row("1000.01"), row("")])).toMatchObject({ ok: true });
  });

  it("requires a whole-number tier of at least 0 and approvals of at least 1", () => {
    for (const tier of ["", "-1", "1.5", "abc", "1e2", " ", "10000"]) {
      expect(buildLimitRows([row("", tier, "1")]), tier).toMatchObject({ ok: false, index: 0, field: "minTier" });
    }
    for (const approvals of ["", "0", "-1", "1.5", "abc", "10000"]) {
      expect(buildLimitRows([row("", "0", approvals)]), approvals).toMatchObject({
        ok: false,
        index: 0,
        field: "requiredApprovals",
      });
    }
    expect(buildLimitRows([row("", "0", "1")])).toMatchObject({ ok: true });
    expect(buildLimitRows([row("", "9999", "9999")])).toMatchObject({ ok: true });
  });

  it("reports the first problem in reading order (range, then field order)", () => {
    expect(buildLimitRows([row("1000", "x", "y"), row("bad", "0", "1")])).toMatchObject({
      ok: false,
      index: 0,
      field: "minTier",
    });
    expect(buildLimitRows([row("1000", "0", "y"), row("bad", "x", "1")])).toMatchObject({
      ok: false,
      index: 0,
      field: "requiredApprovals",
    });
    expect(buildLimitRows([row("bad", "x", "y"), row("")])).toMatchObject({ ok: false, index: 0, field: "maxAmount" });
  });

  it("an empty list is not a table", () => {
    expect(buildLimitRows([])).toMatchObject({ ok: false });
  });
});

describe("rangeStart", () => {
  it("is 0.00 for the first range and the previous upper bound plus 0.01 afterwards", () => {
    const inputs = [row("50,000"), row("100000"), row("")];
    expect(rangeStart(inputs, 0)).toBe("0.00");
    expect(rangeStart(inputs, 1)).toBe("50,000.01");
    expect(rangeStart(inputs, 2)).toBe("100,000.01");
  });

  it("is null while the previous upper bound is not a valid amount", () => {
    expect(rangeStart([row(""), row("")], 1)).toBeNull();
    expect(rangeStart([row("abc"), row("")], 1)).toBeNull();
  });
});
