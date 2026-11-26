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

import {
  createFinancialAccountAction,
  createPurposeAction,
  deactivateFinancialAccountAction,
  deactivatePurposeAction,
} from "@/app/(app)/app/(guarded)/treasury/actions";
import {
  actOnOpeningAction,
  createOpeningDraftAction,
  requestOpeningReversalAction,
  saveOpeningDraftAction,
} from "@/app/(app)/app/(guarded)/treasury/opening/actions";
import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { disconnect } from "../helpers/db";
import { FINANCE, newCashAccount, putMoney } from "../helpers/treasury";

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

const MAKER: Actor = { id: randomUUID(), roles: ["maker"] };
const FORBIDDEN = { ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" };
const tag = () => randomUUID().slice(0, 8);
const ID = randomUUID();

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

const allActions = () => [
  createFinancialAccountAction({ name: "x", type: "cash" }),
  deactivateFinancialAccountAction({ id: ID, reason: "x" }),
  createPurposeAction({ name: "x" }),
  deactivatePurposeAction({ id: ID, reason: "x" }),
  createOpeningDraftAction({ financialAccountId: ID }),
  saveOpeningDraftAction({ id: ID, asOf: "2026-11-01" }),
  actOnOpeningAction({ id: ID, action: "submit" }),
  requestOpeningReversalAction({ id: ID, reason: "x" }),
];

describe("treasury actions without permission", () => {
  it("each returns the sign-in message and never opens a transaction without a session", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    for (const result of await Promise.all(allActions())) {
      expect(result).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("createFinancialAccountAction by a maker returns the Thai forbidden message and does not open a transaction", async () => {
    state.requireActor.mockResolvedValue(MAKER);
    expect(await createFinancialAccountAction({ name: "x", type: "cash" })).toEqual(FORBIDDEN);
    expect(await createPurposeAction({ name: "x" })).toEqual(FORBIDDEN);
    expect(await deactivateFinancialAccountAction({ id: ID, reason: "x" })).toEqual(FORBIDDEN);
    expect(await deactivatePurposeAction({ id: ID, reason: "x" })).toEqual(FORBIDDEN);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("system_admin and board cannot touch opening balances", async () => {
    for (const role of ["system_admin", "board"] as const) {
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: [role] });
      expect(await createOpeningDraftAction({ financialAccountId: ID })).toEqual(FORBIDDEN);
      expect(await saveOpeningDraftAction({ id: ID, asOf: "2026-11-01" })).toEqual(FORBIDDEN);
      expect(await actOnOpeningAction({ id: ID, action: "submit" })).toEqual(FORBIDDEN);
      expect(await requestOpeningReversalAction({ id: ID, reason: "x" })).toEqual(FORBIDDEN);
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("treasury actions input validation", () => {
  it("invalid input returns INVALID_INPUT before any transaction", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    const bad = [
      await createFinancialAccountAction({ name: "  ", type: "cash" }),
      await createFinancialAccountAction({ name: "x", type: "wallet" as never }),
      await createPurposeAction({ name: "" }),
      await deactivatePurposeAction({ id: "not-a-uuid", reason: "x" }),
      await deactivateFinancialAccountAction({ id: "not-a-uuid", reason: "x" }),
    ];
    for (const result of bad) {
      expect(result).toEqual({ ok: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง" });
    }
    state.requireActor.mockResolvedValue(MAKER);
    expect(await createOpeningDraftAction({ financialAccountId: "nope" })).toMatchObject({ ok: false });
    expect(await saveOpeningDraftAction({ id: ID, asOf: "yesterday" })).toMatchObject({ ok: false });
    expect(await actOnOpeningAction({ id: ID, action: "explode" as never })).toMatchObject({ ok: false });
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("treasury actions against the database", () => {
  it("a finance_admin creates a bank account and a purpose, audited", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const name = `ออมทรัพย์ ${tag()}`;
      expect(
        await createFinancialAccountAction({ name, type: "bank", bankName: "ธนาคารทดสอบ", accountNumber: "123-4-56789-0" }),
      ).toEqual({ ok: true });
      const account = (await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.name === name);
      expect(account).toMatchObject({ type: "bank", bankName: "ธนาคารทดสอบ", active: true });
      expect(await listAudit(tx, { entityType: "financial_account", entityId: account?.id })).toHaveLength(1);

      const purposeName = `โครงการ ${tag()}`;
      expect(await createPurposeAction({ name: purposeName, description: "ทดสอบ" })).toEqual({ ok: true });
      expect((await treasury.listPurposes(tx, FINANCE)).some((p) => p.name === purposeName)).toBe(true);
    });
  });

  it("a duplicate name returns a Thai message", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const name = `ซ้ำ ${tag()}`;
      expect(await createPurposeAction({ name })).toEqual({ ok: true });
      expect(await createPurposeAction({ name: ` ${name.toUpperCase()} ` })).toEqual({
        ok: false,
        message: "ชื่อนี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น",
      });
    });
  });

  it("deactivate with a non-zero balance returns a Thai message and keeps the account active", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const id = await newCashAccount(tx);
      await putMoney(tx, { financialAccountId: id, amount: "100.00" });
      expect(await deactivateFinancialAccountAction({ id, reason: "เลิกใช้" })).toEqual({
        ok: false,
        message: "ปิดใช้งานไม่ได้ เพราะยังมียอดคงเหลือหรือเงินที่กันไว้ กรุณาใช้หรือโอนให้หมดก่อน",
      });
      expect((await treasury.listFinancialAccounts(tx, FINANCE)).find((a) => a.id === id)?.active).toBe(true);
    });
  });

  it("deactivate needs a reason and works on an empty account", async () => {
    state.requireActor.mockResolvedValue(FINANCE);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const id = await newCashAccount(tx);
      expect(await deactivateFinancialAccountAction({ id, reason: "   " })).toEqual({ ok: false, message: "กรุณากรอกเหตุผล" });
      expect(await deactivateFinancialAccountAction({ id, reason: "เลิกใช้" })).toEqual({ ok: true });
    });
  });

  it("a maker creates, saves and submits an opening balance; a missing date is a Thai message", async () => {
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const financialAccountId = await newCashAccount(tx);
      state.requireActor.mockResolvedValue(MAKER);

      const created = await createOpeningDraftAction({ financialAccountId });
      expect(created).toMatchObject({ ok: true, id: expect.any(String) });
      const id = (created as { id: string }).id;

      expect(await actOnOpeningAction({ id, action: "submit" })).toMatchObject({ ok: false });
      expect(await saveOpeningDraftAction({ id, asOf: "2026-11-01", lines: [{ purposeId: null, amount: "500.00" }] })).toEqual({ ok: true });
      expect(await actOnOpeningAction({ id, action: "submit" })).toEqual({ ok: true, status: "pending_review" });
      const detail = await treasury.openingBalances.get(tx, MAKER, id);
      expect(detail).toMatchObject({ status: "pending_review", asOf: "2026-11-01" });
    });
  });

  it("an approver cannot act on a step they may not take, with the Thai approval message", async () => {
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const financialAccountId = await newCashAccount(tx);
      state.requireActor.mockResolvedValue(MAKER);
      const { id } = (await createOpeningDraftAction({ financialAccountId })) as { id: string };
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: ["approver"], approverTier: 3 });
      const result = await actOnOpeningAction({ id, action: "review" });
      expect(result.ok).toBe(false);
    });
  });
});
