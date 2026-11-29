import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db";

const state = vi.hoisted(() => ({
  requireActor: vi.fn(),
  withTransaction: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/modules/identity/server", () => ({ requireActor: state.requireActor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: state.withTransaction,
}));

import { assignRolesAction, createUserAction, resetPasswordAction } from "@/app/(app)/app/(guarded)/settings/users/actions";
import { list as listAudit } from "@/modules/audit";
import { IdentityError, createUser } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { prisma } from "@/lib/db";
import { disconnect } from "../helpers/db";

class RolledBack extends Error {}

/** withRollback ของ helpers ใช้ withTransaction ที่เราเปลี่ยนเป็น mock จึงทำย้อนกลับเองด้วย prisma ตรงๆ */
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

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };
const GOOD_PASSWORD = "a-long-enough-password";

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

describe("user administration actions without a session", () => {
  it("each returns ok false and never opens a transaction", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const results = [
      await createUserAction({ name: "x", username: "userx", email: "a@b.co", password: GOOD_PASSWORD }),
      await assignRolesAction({ userId: randomUUID(), roles: [{ role: "maker" }], reason: "x" }),
      await resetPasswordAction({ userId: randomUUID(), newPassword: GOOD_PASSWORD, reason: "x" }),
    ];
    for (const result of results) {
      expect(result).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("user administration actions with the wrong role", () => {
  it("a maker calling assignRolesAction gets the no-permission message", async () => {
    state.requireActor.mockResolvedValue({ id: randomUUID(), roles: ["maker"] });
    const result = await assignRolesAction({ userId: randomUUID(), roles: [{ role: "maker" }], reason: "x" });
    expect(result).toEqual({ ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" });
  });

  it("a maker cannot create users or reset passwords either", async () => {
    state.requireActor.mockResolvedValue({ id: randomUUID(), roles: ["maker"] });
    expect(await createUserAction({ name: "x", username: "userx", email: "a@b.co", password: GOOD_PASSWORD })).toMatchObject({ ok: false });
    expect(await resetPasswordAction({ userId: randomUUID(), newPassword: GOOD_PASSWORD, reason: "x" })).toMatchObject({
      ok: false,
    });
  });
});

describe("input validation", () => {
  it("rejects malformed input before any session or database work", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const bad = await assignRolesAction({ userId: "not-a-uuid", roles: [], reason: "x" });
    expect(bad.ok).toBe(false);
    const unknownRole = await assignRolesAction({
      userId: randomUUID(),
      roles: [{ role: "owner" as never }],
      reason: "x",
    });
    expect(unknownRole.ok).toBe(false);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("against the database", () => {
  it("assignRolesAction passes the reason through to the audit log", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const { userId } = await createUser(tx, ADMIN, {
        name: "ทดสอบ",
        email: `${randomUUID()}@actions-test.invalid`,
        password: GOOD_PASSWORD,
      });

      const result = await assignRolesAction({ userId, roles: [{ role: "checker" }], reason: "เริ่มงานตรวจสอบ" });
      expect(result).toEqual({ ok: true, userId: undefined });

      const rows = await listAudit(tx, { entityType: "user", entityId: userId });
      const assign = rows.find((r) => r.action === "assign_roles");
      expect(assign?.reason).toBe("เริ่มงานตรวจสอบ");
      expect(assign?.actorId).toBe(ADMIN.id);
    });
  });

  it("createUserAction returns the new id, and a duplicate email is a plain Thai message", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const email = `${randomUUID()}@actions-test.invalid`;
      const first = await createUserAction({ name: "คนแรก", username: "firstuser", email, password: GOOD_PASSWORD });
      expect(first.ok).toBe(true);
      expect(first.ok && first.userId).toBeTruthy();

      const second = await createUserAction({ name: "คนที่สอง", username: "seconduser", email, password: GOOD_PASSWORD });
      expect(second).toEqual({ ok: false, message: "อีเมลนี้ถูกใช้แล้ว กรุณาใช้อีเมลอื่น" });
    });
  });

  it("never returns or logs the password", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const result = await createUserAction({
        name: "x",
        username: "secretuser",
        email: `${randomUUID()}@actions-test.invalid`,
        password: GOOD_PASSWORD,
      });
      expect(JSON.stringify(result)).not.toContain(GOOD_PASSWORD);
    });
    state.withTransaction.mockRejectedValueOnce(new Error(`boom ${GOOD_PASSWORD}`));
    const failed = await createUserAction({ name: "x", username: "secretuser", email: "a@b.co", password: GOOD_PASSWORD });
    expect(failed.ok).toBe(false);
    expect(JSON.stringify(failed)).not.toContain(GOOD_PASSWORD);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(GOOD_PASSWORD);
    logged.mockRestore();
  });
});

