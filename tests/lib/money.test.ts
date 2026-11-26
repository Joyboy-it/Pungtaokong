import { describe, expect, it } from "vitest";
import { MoneyError, formatThb, parseMoney, sumMoney, toDb } from "@/lib/money";

describe("parseMoney", () => {
  it("parses a plain decimal string", () => {
    expect(toDb(parseMoney("1234.50"))).toBe("1234.50");
  });

  it("accepts whole numbers and one decimal place", () => {
    expect(toDb(parseMoney("5"))).toBe("5.00");
    expect(toDb(parseMoney("5.5"))).toBe("5.50");
  });

  it.each(["12.345", "1e3", "", "-5", " 5", "5 ", "1,000.00", "abc", ".5"])(
    "rejects %j",
    (input) => {
      expect(() => parseMoney(input)).toThrow(MoneyError);
    },
  );

  it("rejects a number value", () => {
    expect(() => parseMoney(12.5 as unknown as string)).toThrow(MoneyError);
  });
});

describe("sumMoney", () => {
  it("adds without floating point error", () => {
    const total = sumMoney([parseMoney("0.10"), parseMoney("0.20")]);
    expect(toDb(total)).toBe("0.30");
  });

  it("returns zero for an empty list", () => {
    expect(toDb(sumMoney([]))).toBe("0.00");
  });
});

describe("formatThb", () => {
  it("adds thousands separators and two decimals", () => {
    expect(formatThb(parseMoney("1234.5"))).toBe("1,234.50");
    expect(formatThb(parseMoney("1000000"))).toBe("1,000,000.00");
  });

  it("keeps the sign of a negative balance", () => {
    expect(formatThb(parseMoney("0").minus(parseMoney("1234.5")))).toBe("-1,234.50");
  });
});
