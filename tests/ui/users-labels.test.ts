import { describe, expect, it } from "vitest";
import { ROLES, identityErrorMessage, roleDescription, roleLabel } from "@/app/(app)/app/(guarded)/settings/users/labels";
import type { IdentityErrorCode, Role } from "@/modules/identity";

// ถ้ามี code หรือ role ใหม่ในโมดูล identity ที่ยังไม่อยู่ในรายการนี้ คอมไพเลอร์จะแจ้งตรงนี้
const ERROR_CODES = {
  UNAUTHENTICATED: true,
  FORBIDDEN: true,
  SELF_GRANT: true,
  TIER_REQUIRED: true,
  REASON_REQUIRED: true,
  DUPLICATE_ROLE: true,
  USER_NOT_FOUND: true,
  WEAK_PASSWORD: true,
  EMAIL_TAKEN: true,
  INVALID_EMAIL: true,
  USERNAME_TAKEN: true,
  INVALID_USERNAME: true,
  ALREADY_BOOTSTRAPPED: true,
  LAST_ADMIN: true,
  INVALID_TEXT_SIZE: true,
  INVALID_LANGUAGE: true,
  WRONG_PASSWORD: true,
  LINE_ALREADY_LINKED: true,
  LINE_NOT_LINKED: true,
  LINE_LINK_EXPIRED: true,
  LINE_TAKEN: true,
} satisfies Record<IdentityErrorCode, true>;

const ROLE_KEYS = {
  maker: true,
  checker: true,
  approver: true,
  finance_admin: true,
  board: true,
  system_admin: true,
  content_editor: true,
  content_publisher: true,
} satisfies Record<Role, true>;

const NO_ENGLISH = /[A-Za-z]/;

describe("roleLabel", () => {
  it("uses the agreed Thai names", () => {
    expect(roleLabel("maker")).toBe("ผู้บันทึกรายการ");
    expect(roleLabel("checker")).toBe("ผู้ตรวจสอบ");
    expect(roleLabel("approver")).toBe("ผู้อนุมัติ");
    expect(roleLabel("finance_admin")).toBe("ผู้ดูแลการเงิน");
    expect(roleLabel("board")).toBe("กรรมการ");
    expect(roleLabel("system_admin")).toBe("ผู้ดูแลระบบ");
    expect(roleLabel("content_editor")).toBe("ผู้เขียนเนื้อหาเว็บ");
    expect(roleLabel("content_publisher")).toBe("ผู้เผยแพร่เนื้อหาเว็บ");
  });

  it("covers every role with plain Thai text", () => {
    expect(ROLES.slice().sort()).toEqual(Object.keys(ROLE_KEYS).filter((role) => role !== "approver").sort());
    for (const role of ROLES) {
      expect(roleLabel(role)).not.toBe("");
      expect(roleLabel(role)).not.toMatch(NO_ENGLISH);
      expect(roleDescription(role)).not.toBe("");
      expect(roleDescription(role)).not.toMatch(NO_ENGLISH);
    }
  });
});

describe("identityErrorMessage", () => {
  it("covers every error code with plain Thai text", () => {
    for (const code of Object.keys(ERROR_CODES) as IdentityErrorCode[]) {
      const message = identityErrorMessage(code);
      expect(message, code).not.toBe("");
      expect(message, code).not.toMatch(NO_ENGLISH);
    }
  });
});
