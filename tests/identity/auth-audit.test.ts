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
    succeeded: true,
    newSession: false,
    ip: "203.0.113.7",
    userAgent: "test-agent",
    ...over,
  };
}

const CASES: { name: string; input: AuthRequestInfo; action: string; after?: unknown }[] = [
  { name: "password sign-in", input: info({ path: "/sign-in/email", newSession: true }), action: "sign_in", after: { method: "password" } },
  { name: "username sign-in", input: info({ path: "/sign-in/username", newSession: true }), action: "sign_in", after: { method: "username" } },
  { name: "LINE sign-in", input: info({ path: "/callback/line", newSession: true }), action: "sign_in", after: { method: "line" } },
  { name: "password change", input: info({ path: "/change-password" }), action: "change_password" },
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

  it("ignores a password sign-in that did not create a session", () => {
    expect(describeAuthEvent(info({ path: "/sign-in/email", newSession: false }))).toBeNull();
  });

  it("ignores a LINE callback that did not create a session", () => {
    expect(describeAuthEvent(info({ path: "/callback/line", newSession: false }))).toBeNull();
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
    for (const path of ["/sign-out", "/get-session"]) {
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
