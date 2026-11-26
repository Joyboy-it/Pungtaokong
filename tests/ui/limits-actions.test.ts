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

import { saveLimitsAction } from "@/app/(app)/app/(guarded)/settings/limits/actions";
import type { LimitInput } from "@/app/(app)/app/(guarded)/settings/limits/limits-form";
import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { settings } from "@/modules/settings";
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

const ADMIN: Actor = { id: randomUUID(), roles: ["system_admin"] };
const ROWS: LimitInput[] = [
  { maxAmount: "50,000", minTier: "1", requiredApprovals: "1" },
  { maxAmount: "", minTier: "2", requiredApprovals: "2" },
];

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

describe("saveLimitsAction permissions", () => {
  it("no session: ok false and no transaction", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    expect(await saveLimitsAction({ rows: ROWS, reason: "x" })).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("finance_admin, maker and board are refused without a transaction", async () => {
    for (const role of ["finance_admin", "maker", "board"] as const) {
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: [role] });
      expect(await saveLimitsAction({ rows: ROWS, reason: "x" })).toEqual({ ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" });
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("saveLimitsAction validation", () => {
  it("rejects malformed payloads before any session or transaction", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const bad = [
      await saveLimitsAction({ rows: [], reason: "x" }),
      await saveLimitsAction({ rows: "nope" as never, reason: "x" }),
      await saveLimitsAction({ rows: [{ maxAmount: 5 as never, minTier: "0", requiredApprovals: "1" }], reason: "x" }),
      await saveLimitsAction({ rows: ROWS, reason: 5 as never }),
    ];
    for (const result of bad) expect(result.ok).toBe(false);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("re-checks the rows on the server and names the range and the problem in Thai", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const result = await saveLimitsAction({
      rows: [
        { maxAmount: "5000", minTier: "0", requiredApprovals: "1" },
        { maxAmount: "4000", minTier: "1", requiredApprovals: "1" },
        { maxAmount: "", minTier: "2", requiredApprovals: "2" },
      ],
      reason: "x",
    });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.message).toContain("ช่วงที่ 2");
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("saveLimitsAction against the database", () => {
  it("creates the next version with computed bounds, audited with the reason", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const before = await settings.currentApprovalLimits(tx);
      expect(await saveLimitsAction({ rows: ROWS, reason: "ตามมติที่ประชุม" })).toEqual({ ok: true });

      const current = await settings.currentApprovalLimits(tx);
      expect(current?.version).toBe((before?.version ?? 0) + 1);
      expect(current?.rows).toEqual([
        { minAmount: "0.00", maxAmount: "50000.00", minTier: 1, requiredApprovals: 1 },
        { minAmount: "50000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
      ]);
      const audit = await listAudit(tx, { entityType: "approval_limits", entityId: current?.versionId ?? "" });
      expect(audit[0]).toMatchObject({ action: "replace", actorId: ADMIN.id, reason: "ตามมติที่ประชุม" });
    });
  });

  it("a blank reason is refused and no version is created", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const before = await settings.currentApprovalLimits(tx);
      expect(await saveLimitsAction({ rows: ROWS, reason: "   " })).toEqual({ ok: false, message: "กรุณากรอกเหตุผล" });
      expect((await settings.currentApprovalLimits(tx))?.version).toBe(before?.version);
    });
  });

  it("never logs more than the error name", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.withTransaction.mockRejectedValueOnce(new Error("secret-detail"));
    const result = await saveLimitsAction({ rows: ROWS, reason: "x" });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secret-detail");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-detail");
    logged.mockRestore();
  });
});
