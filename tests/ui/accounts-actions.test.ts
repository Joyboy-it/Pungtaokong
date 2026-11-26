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

import { createAccountAction, deactivateAccountAction } from "@/app/(app)/app/(guarded)/settings/accounts/actions";
import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { disconnect } from "../helpers/db";

class RolledBack extends Error {}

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

const FINANCE: Actor = { id: randomUUID(), roles: ["finance_admin"] };
const tag = () => randomUUID().replace(/-/g, "").slice(0, 8);

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

describe("account actions without permission", () => {
  it("each returns ok false and never opens a transaction when there is no session", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const results = [
      await createAccountAction({ code: "1", name: "x", type: "asset" }),
      await deactivateAccountAction({ key: "ACC_1", reason: "x" }),
    ];
    for (const result of results) expect(result).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("system_admin, maker and board are refused without opening a transaction", async () => {
    for (const role of ["system_admin", "maker", "board"] as const) {
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: [role] });
      expect(await createAccountAction({ code: "1", name: "x", type: "asset" })).toEqual({
        ok: false,
        message: "คุณไม่มีสิทธิ์ทำรายการนี้",
      });
      expect(await deactivateAccountAction({ key: "ACC_1", reason: "x" })).toEqual({
        ok: false,
        message: "คุณไม่มีสิทธิ์ทำรายการนี้",
      });
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("input validation", () => {
  it("rejects malformed input before any transaction", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    const bad = [
      await createAccountAction({ code: "", name: "x", type: "asset" }),
      await createAccountAction({ code: "1 2", name: "x", type: "asset" }),
      await createAccountAction({ code: "1", name: "   ", type: "asset" }),
      await createAccountAction({ code: "1", name: "x", type: "cash" as never }),
      await deactivateAccountAction({ key: "", reason: "x" }),
    ];
    for (const result of bad) expect(result.ok).toBe(false);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("against the database", () => {
  it("a finance_admin creates an account with key ACC_<code>, audited", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const code = `T${tag()}`;
      expect(await createAccountAction({ code: ` ${code} `, name: "  บัญชีทดสอบ ", type: "expense" })).toEqual({ ok: true });

      const account = await ledger.findAccount(tx, `ACC_${code}`);
      expect(account).toMatchObject({ type: "expense", active: true });
      const stored = await tx.account.findUniqueOrThrow({ where: { key: `ACC_${code}` } });
      expect(stored).toMatchObject({ code, name: "บัญชีทดสอบ" });
      const audit = await listAudit(tx, { entityType: "account", entityId: stored.id });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ action: "create", actorId: FINANCE.id });
    });
  });

  it("a duplicate code is a plain Thai message and creates nothing", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const code = `T${tag()}`;
      expect(await createAccountAction({ code, name: "แรก", type: "asset" })).toEqual({ ok: true });
      expect(await createAccountAction({ code, name: "ซ้ำ", type: "asset" })).toEqual({
        ok: false,
        message: "รหัสบัญชีนี้ถูกใช้แล้ว กรุณาใช้รหัสอื่น",
      });
      expect(await tx.account.count({ where: { code } })).toBe(1);
    });
  });

  it("a unique violation raised by a concurrent request is also the same Thai message", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    state.withTransaction.mockRejectedValueOnce(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }));
    expect(await createAccountAction({ code: `T${tag()}`, name: "x", type: "asset" })).toEqual({
      ok: false,
      message: "รหัสบัญชีนี้ถูกใช้แล้ว กรุณาใช้รหัสอื่น",
    });
  });

  it("deactivating needs a reason, then keeps the account and audits the reason", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const code = `T${tag()}`;
      await createAccountAction({ code, name: "เลิกใช้", type: "asset" });
      const key = `ACC_${code}`;

      expect(await deactivateAccountAction({ key, reason: "   " })).toEqual({ ok: false, message: "กรุณากรอกเหตุผล" });
      expect((await ledger.findAccount(tx, key))?.active).toBe(true);

      expect(await deactivateAccountAction({ key, reason: "ใช้บัญชีอื่นแทน" })).toEqual({ ok: true });
      expect((await ledger.findAccount(tx, key))?.active).toBe(false);
      const stored = await tx.account.findUniqueOrThrow({ where: { key } });
      const audit = await listAudit(tx, { entityType: "account", entityId: stored.id });
      expect(audit.find((row) => row.action === "deactivate")?.reason).toBe("ใช้บัญชีอื่นแทน");
    });
  });

  it("deactivating an unknown account is a plain message", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      expect(await deactivateAccountAction({ key: `NOPE_${tag()}`, reason: "x" })).toEqual({
        ok: false,
        message: "ไม่พบบัญชีนี้ในระบบ",
      });
    });
  });

  it("never logs more than the error name", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.withTransaction.mockRejectedValueOnce(new Error("secret-detail"));
    const result = await createAccountAction({ code: `T${tag()}`, name: "x", type: "asset" });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secret-detail");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-detail");
    logged.mockRestore();
  });
});
