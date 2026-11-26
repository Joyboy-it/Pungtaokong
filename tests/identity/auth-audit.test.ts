import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { list as listAudit } from "@/modules/audit";
import { describeAuthEvent, recordAuthEvent } from "@/modules/identity/internal/auth-audit";
import type { AuthRequestInfo } from "@/modules/identity/internal/auth-audit";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const USER = randomUUID();

function info(over: Partial<AuthRequestInfo> & { path: string }): AuthRequestInfo {
  return {
    userId: USER,
    pendingTwoFactor: false,
    succeeded: true,
    newSession: false,
    ip: "203.0.113.7",
    userAgent: "test-agent",
    ...over,
  };
}

const CASES: { name: string; input: AuthRequestInfo; action: string; after?: unknown }[] = [
  { name: "password sign-in", input: info({ path: "/sign-in/email", newSession: true }), action: "sign_in", after: { method: "password" } },
  { name: "passkey sign-in", input: info({ path: "/passkey/verify-authentication", newSession: true }), action: "sign_in", after: { method: "passkey" } },
  {
    name: "totp sign-in",
    input: info({ path: "/two-factor/verify-totp", pendingTwoFactor: true, newSession: true }),
    action: "sign_in",
    after: { method: "totp" },
  },
  { name: "totp setup confirmed", input: info({ path: "/two-factor/verify-totp", newSession: true }), action: "two_factor_enable" },
  { name: "backup code sign-in", input: info({ path: "/two-factor/verify-backup-code", pendingTwoFactor: true, newSession: true }), action: "sign_in", after: { method: "backup_code" } },
  { name: "password change", input: info({ path: "/change-password" }), action: "change_password" },
  { name: "totp disabled", input: info({ path: "/two-factor/disable" }), action: "two_factor_disable" },
  { name: "backup codes regenerated", input: info({ path: "/two-factor/generate-backup-codes" }), action: "backup_codes_regenerate" },
  { name: "passkey added", input: info({ path: "/passkey/verify-registration" }), action: "passkey_add" },
  { name: "passkey removed", input: info({ path: "/passkey/delete-passkey" }), action: "passkey_remove" },
];

describe("describeAuthEvent", () => {
  for (const c of CASES) {
    it(`describes ${c.name}`, () => {
      const event = describeAuthEvent(c.input);
      expect(event).not.toBeNull();
      expect(event?.action).toBe(c.action);
      expect(event?.entityType).toBe("user");
      expect(event?.entityId).toBe(USER);
      expect(event?.actorId).toBe(USER);
      expect(event?.after).toEqual(c.after);
      expect(event?.ip).toBe("203.0.113.7");
      expect(event?.userAgent).toBe("test-agent");
    });
  }

  it("ignores password sign-in that is still waiting for the second factor", () => {
    expect(describeAuthEvent(info({ path: "/sign-in/email", newSession: false }))).toBeNull();
  });

  it("ignores a repeated totp verification that created no session", () => {
    expect(describeAuthEvent(info({ path: "/two-factor/verify-totp", newSession: false }))).toBeNull();
  });

  it("ignores failed requests on every known path", () => {
    for (const c of CASES) {
      expect(describeAuthEvent({ ...c.input, succeeded: false })).toBeNull();
    }
  });

  it("ignores requests without a known user", () => {
    for (const c of CASES) {
      expect(describeAuthEvent({ ...c.input, userId: null })).toBeNull();
    }
  });

  it("ignores paths that are not audited", () => {
    for (const path of ["/sign-out", "/get-session", "/passkey/list-user-passkeys", "/two-factor/enable"]) {
      expect(describeAuthEvent(info({ path, newSession: true }))).toBeNull();
    }
  });

  it("never carries secrets: only a method is ever stored", () => {
    for (const c of CASES) {
      const event = describeAuthEvent(c.input);
      expect(event?.before).toBeUndefined();
      expect(event?.reason).toBeUndefined();
      const keys = event?.after && typeof event.after === "object" ? Object.keys(event.after) : [];
      expect(keys.filter((k) => k !== "method")).toEqual([]);
    }
  });
});

describe("recordAuthEvent", () => {
  it("writes one audit row for an audited event", async () => {
    await withRollback(async (tx) => {
      // ผู้ใช้ไม่ต้องมีจริง: audit_log ไม่มี FK ที่ actor_id (append-only)
      const result = await recordAuthEvent(tx, info({ path: "/change-password" }));
      expect(result?.id).toBeTruthy();
      const rows = await listAudit(tx, { entityType: "user", entityId: USER });
      expect(rows.map((r) => r.action)).toEqual(["change_password"]);
      expect(rows[0].actorId).toBe(USER);
    });
  });

  it("writes nothing and returns null for an event that is not audited", async () => {
    await withRollback(async (tx) => {
      const result = await recordAuthEvent(tx, info({ path: "/sign-in/email", newSession: false }));
      expect(result).toBeNull();
      expect(await listAudit(tx, { entityType: "user", entityId: USER })).toEqual([]);
    });
  });
});
