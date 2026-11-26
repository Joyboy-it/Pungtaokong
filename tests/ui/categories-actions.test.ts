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
  createCategoryAction,
  deactivateCategoryAction,
} from "@/app/(app)/app/(guarded)/settings/categories/actions";
import { prisma } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { IdentityError } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import type { AccountType } from "@/modules/ledger";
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
const tag = () => randomUUID().replace(/-/g, "").slice(0, 8);

async function newAccount(tx: Tx, type: AccountType): Promise<string> {
  const key = `CATUI_${tag()}`;
  await ledger.createAccount(tx, { key, code: `8${tag()}`, name: "บัญชีทดสอบ", type }, ADMIN.id);
  return key;
}

function useTx(tx: Tx) {
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
}

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});

describe("category actions without permission", () => {
  it("no session: ok false, no transaction", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    const input = { kind: "expense" as const, name: "x", parentId: null, accountKey: "K" };
    expect(await createCategoryAction(input)).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(await deactivateCategoryAction({ id: randomUUID(), reason: "x" })).toEqual({
      ok: false,
      message: "กรุณาเข้าสู่ระบบอีกครั้ง",
    });
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("finance_admin, maker and board are refused without a transaction", async () => {
    for (const role of ["finance_admin", "maker", "board"] as const) {
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: [role] });
      const forbidden = { ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" };
      expect(await createCategoryAction({ kind: "expense", name: "x", parentId: null, accountKey: "K" })).toEqual(forbidden);
      expect(await deactivateCategoryAction({ id: randomUUID(), reason: "x" })).toEqual(forbidden);
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("input validation", () => {
  it("rejects malformed input before any transaction", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    const bad = [
      await createCategoryAction({ kind: "other" as never, name: "x", parentId: null, accountKey: "K" }),
      await createCategoryAction({ kind: "expense", name: "  ", parentId: null, accountKey: "K" }),
      await createCategoryAction({ kind: "expense", name: "x", parentId: "not-a-uuid", accountKey: "K" }),
      await createCategoryAction({ kind: "expense", name: "x", parentId: null, accountKey: "" }),
      await deactivateCategoryAction({ id: "not-a-uuid", reason: "x" }),
    ];
    for (const result of bad) expect(result.ok).toBe(false);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("against the database", () => {
  it("creates a main category and a sub-category, trimmed and audited", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      useTx(tx);
      const accountKey = await newAccount(tx, "expense");
      const name = `หมวด ${tag()}`;
      expect(await createCategoryAction({ kind: "expense", name: ` ${name} `, parentId: null, accountKey })).toEqual({ ok: true });
      const root = await tx.category.findFirstOrThrow({ where: { name } });
      expect(root.parentId).toBeNull();

      expect(await createCategoryAction({ kind: "expense", name: "ย่อย", parentId: root.id, accountKey })).toEqual({ ok: true });
      const child = await tx.category.findFirstOrThrow({ where: { parentId: root.id } });
      const audit = await listAudit(tx, { entityType: "category", entityId: child.id });
      expect(audit[0]).toMatchObject({ action: "create", actorId: ADMIN.id });
    });
  });

  it("each module error becomes a plain Thai message and nothing is stored", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      useTx(tx);
      const expenseKey = await newAccount(tx, "expense");
      const revenueKey = await newAccount(tx, "revenue");
      const name = `หมวด ${tag()}`;

      expect(await createCategoryAction({ kind: "income", name, parentId: null, accountKey: expenseKey })).toEqual({
        ok: false,
        message: "บัญชีที่เลือกไม่ตรงกับชนิดหมวด รายรับใช้บัญชีประเภทรายได้ รายจ่ายใช้บัญชีประเภทค่าใช้จ่าย",
      });
      expect(await createCategoryAction({ kind: "expense", name, parentId: null, accountKey: `NOPE_${tag()}` })).toEqual({
        ok: false,
        message: "ไม่พบบัญชีที่เลือกในผังบัญชี",
      });
      await ledger.deactivateAccount(tx, revenueKey, ADMIN.id, "เลิกใช้");
      expect(await createCategoryAction({ kind: "income", name, parentId: null, accountKey: revenueKey })).toEqual({
        ok: false,
        message: "บัญชีที่เลือกปิดใช้งานแล้ว กรุณาเลือกบัญชีอื่น",
      });
      expect(await tx.category.count({ where: { name } })).toBe(0);

      await createCategoryAction({ kind: "expense", name, parentId: null, accountKey: expenseKey });
      expect(await createCategoryAction({ kind: "expense", name, parentId: null, accountKey: expenseKey })).toEqual({
        ok: false,
        message: "มีหมวดหมู่ชื่อนี้อยู่แล้วในระดับเดียวกัน กรุณาใช้ชื่ออื่น",
      });
      expect(await tx.category.count({ where: { name } })).toBe(1);

      const root = await tx.category.findFirstOrThrow({ where: { name } });
      await createCategoryAction({ kind: "expense", name: "ย่อย", parentId: root.id, accountKey: expenseKey });
      const child = await tx.category.findFirstOrThrow({ where: { parentId: root.id } });
      expect(await createCategoryAction({ kind: "expense", name: "ย่อยของย่อย", parentId: child.id, accountKey: expenseKey })).toEqual({
        ok: false,
        message: "หมวดหมู่ซ้อนได้สองระดับเท่านั้น ไม่สามารถสร้างหมวดย่อยใต้หมวดย่อยได้",
      });
      expect(await createCategoryAction({ kind: "income", name: "ย่อยอื่น", parentId: root.id, accountKey: expenseKey })).toMatchObject({
        ok: false,
      });
    });
  });

  it("deactivating needs a reason, keeps the row and audits the reason", async () => {
    state.requireActor.mockResolvedValue(ADMIN);
    await withRollback(async (tx) => {
      useTx(tx);
      const accountKey = await newAccount(tx, "expense");
      const name = `หมวด ${tag()}`;
      await createCategoryAction({ kind: "expense", name, parentId: null, accountKey });
      const row = await tx.category.findFirstOrThrow({ where: { name } });

      expect(await deactivateCategoryAction({ id: row.id, reason: "  " })).toEqual({ ok: false, message: "กรุณากรอกเหตุผล" });
      expect((await tx.category.findUniqueOrThrow({ where: { id: row.id } })).active).toBe(true);

      expect(await deactivateCategoryAction({ id: row.id, reason: "รวมกับหมวดอื่น" })).toEqual({ ok: true });
      expect((await tx.category.findUniqueOrThrow({ where: { id: row.id } })).active).toBe(false);
      const audit = await listAudit(tx, { entityType: "category", entityId: row.id });
      expect(audit.find((a) => a.action === "deactivate")?.reason).toBe("รวมกับหมวดอื่น");

      expect(await deactivateCategoryAction({ id: randomUUID(), reason: "x" })).toEqual({
        ok: false,
        message: "ไม่พบหมวดหมู่นี้ในระบบ",
      });
    });
  });
});
