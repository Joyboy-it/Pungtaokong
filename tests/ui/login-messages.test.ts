import { describe, expect, it } from "vitest";
import { errorKind, loginMessage } from "@/app/(public)/login/messages";

describe("errorKind", () => {
  it("maps 429 to locked", () => {
    expect(errorKind({ status: 429 }, "invalid_credentials")).toBe("locked");
  });

  it("maps a missing status or a server error to network", () => {
    expect(errorKind({}, "invalid_credentials")).toBe("network");
    expect(errorKind(null, "invalid_code")).toBe("network");
    expect(errorKind({ status: 0 }, "invalid_credentials")).toBe("network");
    expect(errorKind({ status: 500 }, "invalid_credentials")).toBe("network");
  });

  it("maps every other failure to the same fallback so identity errors cannot be told apart", () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(errorKind({ status }, "invalid_credentials")).toBe("invalid_credentials");
    }
    expect(errorKind({ status: 401 }, "invalid_code")).toBe("invalid_code");
  });
});

describe("loginMessage", () => {
  it("uses the agreed generic text for invalid credentials", () => {
    expect(loginMessage("invalid_credentials")).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง");
  });

  it("never mentions whether an email exists", () => {
    for (const kind of ["invalid_credentials", "invalid_code", "invalid_backup_code", "locked", "passkey_failed", "network"] as const) {
      expect(loginMessage(kind)).not.toMatch(/ไม่พบ|ไม่มีอีเมล|ไม่มีบัญชี|ไม่มีผู้ใช้/);
    }
  });
});
