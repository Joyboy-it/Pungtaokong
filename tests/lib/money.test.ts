import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { MoneyError, formatQuantity, formatThb, lineAmount, parseMoney, parseQuantity, sumMoney, toDb } from "@/lib/money";
import { parseQuantityInput } from "@/ui/money-input";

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

describe("lineAmount", () => {
  it("rounds half up to two decimals", () => {
    expect(lineAmount(new Decimal("1.005"), new Decimal("1.00")).toFixed(2)).toBe("1.01");
    expect(lineAmount(new Decimal("0.5"), new Decimal("0.03")).toFixed(2)).toBe("0.02");
    expect(lineAmount(new Decimal("2.5"), new Decimal("120.00")).toFixed(2)).toBe("300.00");
  });

  it("rejects an amount with more than 16 integer digits", () => {
    expect(() => lineAmount(new Decimal("999999999"), new Decimal("99999999999999.99"))).toThrow(MoneyError);
  });
});

describe("parseQuantity", () => {
  it("accepts up to three decimals", () => {
    expect(parseQuantity("2.5").toString()).toBe("2.5");
    expect(parseQuantity("0.001").toString()).toBe("0.001");
  });

  it.each(["0", "-1", "1.0001", "1,5", "", "1234567890", "0.000"])("rejects %j", (input) => {
    expect(() => parseQuantity(input)).toThrow(MoneyError);
  });
});

describe("formatQuantity", () => {
  it("drops trailing zeros", () => {
    expect(formatQuantity(new Decimal("2.500"))).toBe("2.5");
    expect(formatQuantity(new Decimal("1.000"))).toBe("1");
    expect(formatQuantity(new Decimal("0.125"))).toBe("0.125");
  });
});

describe("parseQuantityInput", () => {
  it("trims and parses, or returns null", () => {
    expect(parseQuantityInput("  2.5 ")?.toString()).toBe("2.5");
    expect(parseQuantityInput("abc")).toBeNull();
  });
});
