import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const state = vi.hoisted(() => ({ withTransaction: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: state.withTransaction,
}));

import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { handleAuthAudit } from "@/modules/identity/internal/auth-audit";
import type { AuthHookContext } from "@/modules/identity/internal/auth-audit";
import { auth } from "@/modules/identity/server";
import { disconnect } from "../helpers/db";

class RolledBack extends Error {}

/** withRollback ของ helpers ใช้ withTransaction ที่ถูก mock จึงย้อนกลับเองด้วย prisma ตรงๆ */
async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      await fn(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

afterAll(async () => {
  await disconnect();
});

const USER = randomUUID();
const sessionOf = (id: string) => ({ session: { ipAddress: "203.0.113.9", userAgent: "hook-agent" }, user: { id } });

function ctx(over: {
  path: string;
  newSession?: ReturnType<typeof sessionOf> | null;
  session?: ReturnType<typeof sessionOf> | null;
  returned?: unknown;
  cookie?: string;
}): AuthHookContext {
  return {
    path: over.path,
    headers: new Headers(over.cookie ? { cookie: over.cookie } : {}),
    context: {
      returned: over.returned ?? { status: true },
      newSession: over.newSession ?? null,
      session: over.session ?? null,
      createAuthCookie: (name: string) => ({ name: `better-auth.${name}` }),
    },
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  state.withTransaction.mockReset();
});

describe("auth wiring", () => {
  it("runs the audit hook after every other plugin, so a pending two-factor challenge has already cleared newSession", () => {
    const ids = (auth.options.plugins ?? []).map((p) => p.id);
    expect(ids).toContain("two-factor");
    expect(ids.at(-1)).toBe("audit-account-events");
  });
});

describe("handleAuthAudit", () => {
  it("records a successful password sign-in with the session's ip and user agent", async () => {
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (t: Tx) => unknown) => fn(tx));
      await handleAuthAudit(ctx({ path: "/sign-in/email", newSession: sessionOf(USER) }));
      const rows = await listAudit(tx, { entityType: "user", entityId: USER });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "sign_in", actorId: USER, ip: "203.0.113.9", userAgent: "hook-agent" });
      expect(rows[0].after).toEqual({ method: "password" });
    });
  });

  it("tells totp sign-in from totp setup by the two-factor challenge cookie", async () => {
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (t: Tx) => unknown) => fn(tx));
      await handleAuthAudit(
        ctx({ path: "/two-factor/verify-totp", newSession: sessionOf(USER), cookie: "a=1; better-auth.two_factor=abc; b=2" }),
      );
      await handleAuthAudit(ctx({ path: "/two-factor/verify-totp", newSession: sessionOf(USER), cookie: "better-auth.session_token=xyz" }));
      const rows = await listAudit(tx, { entityType: "user", entityId: USER });
      expect(rows.map((r) => r.action).sort()).toEqual(["sign_in", "two_factor_enable"]);
    });
  });

  it("uses the existing session's user for requests that create no session", async () => {
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (t: Tx) => unknown) => fn(tx));
      await handleAuthAudit(ctx({ path: "/change-password", session: sessionOf(USER) }));
      const rows = await listAudit(tx, { entityType: "user", entityId: USER });
      expect(rows.map((r) => r.action)).toEqual(["change_password"]);
    });
  });

  it("writes nothing when the endpoint returned an error", async () => {
    await handleAuthAudit(
      ctx({ path: "/change-password", session: sessionOf(USER), returned: new APIError("BAD_REQUEST", { message: "x" }) }),
    );
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("writes nothing for paths that are not audited, without opening a transaction", async () => {
    await handleAuthAudit(ctx({ path: "/get-session", session: sessionOf(USER) }));
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("does not throw when the audit write fails, and logs only the error name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    class DbDown extends Error {
      override name = "DbDown";
    }
    state.withTransaction.mockRejectedValue(new DbDown("password=hunter2 connection refused"));
    await expect(handleAuthAudit(ctx({ path: "/sign-in/email", newSession: sessionOf(USER) }))).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    const message = String(log.mock.calls[0]?.[0]);
    expect(message).toContain("DbDown");
    expect(message).not.toContain("hunter2");
  });
});
