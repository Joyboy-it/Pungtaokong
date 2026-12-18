import { describe, expect, it } from "vitest";
import { MemberError, parseMemberCode } from "@/modules/members";

describe("parseMemberCode", () => {
  it("accepts 1-8 digits and drops leading zeros", () => {
    expect(parseMemberCode("8")).toBe("8");
    expect(parseMemberCode("0099")).toBe("99");
    expect(parseMemberCode("88888888")).toBe("88888888");
    expect(parseMemberCode(" 999 ")).toBe("999");
    expect(parseMemberCode("0099")).toBe(parseMemberCode("99"));
  });

  it.each(["", "   ", "0", "000", "123456789", "12a", "A1", "1 2", "-5", "1.5", "๑๒๓"])("rejects %j", (value) => {
    expect(() => parseMemberCode(value)).toThrow(MemberError);
    try {
      parseMemberCode(value);
    } catch (error) {
      expect((error as MemberError).code).toBe("CODE_INVALID");
    }
  });
});
