import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  createExpenseDraftAction,
  previewExpenseAction,
  removeExpenseFileAction,
  saveExpenseDraftAction,
  submitExpenseAction,
} from "@/app/(app)/app/(guarded)/expenses/actions";
import { prisma } from "@/lib/db";
import { expenses } from "@/modules/expenses";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { SettingsError, settings } from "@/modules/settings";
import { disconnect } from "../helpers/db";
import { checker, draftExpense, maker, pdf, tempDocumentStorage, today, world } from "../helpers/expenses";

class RolledBack extends Error {}

async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw new RolledBack();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

tempDocumentStorage();
afterAll(async () => {
  await disconnect();
});

const FORBIDDEN = { ok: false, message: "คุณไม่มีสิทธิ์ทำรายการนี้" };
const INVALID = { ok: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง" };
const ID = randomUUID();

beforeEach(() => {
  vi.clearAllMocks();
  state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn({} as Tx));
});
afterEach(() => vi.restoreAllMocks());

const allActions = () => [
  createExpenseDraftAction(),
  saveExpenseDraftAction({ id: ID, patch: { payee: "x" } }),
  removeExpenseFileAction({ id: ID, documentId: ID, reason: "x" }),
  previewExpenseAction({ id: ID }),
  submitExpenseAction({ id: ID }),
];

describe("expense actions without permission", () => {
  it("each returns the sign-in message and never opens a transaction without a session", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    for (const result of await Promise.all(allActions())) {
      expect(result).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("a forbidden user gets the Thai message and no transaction is opened", async () => {
    for (const role of ["checker", "approver", "board", "system_admin", "finance_admin"] as const) {
      state.requireActor.mockResolvedValue({ id: randomUUID(), roles: [role], approverTier: 1 } satisfies Actor);
      for (const result of await Promise.all(allActions())) expect(result).toEqual(FORBIDDEN);
    }
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("expense actions input validation", () => {
  it("rejects malformed input before any transaction", async () => {
    state.requireActor.mockResolvedValue(maker());
    const bad = [
      await saveExpenseDraftAction({ id: "nope", patch: {} }),
      await saveExpenseDraftAction({ id: ID, patch: { expenseDate: "yesterday" } }),
      await saveExpenseDraftAction({ id: ID, patch: { lines: [{ categoryId: "x", description: "", amount: "1" }] } }),
      await saveExpenseDraftAction({ id: ID, patch: { payee: "x".repeat(201) } }),
      await saveExpenseDraftAction({
        id: ID,
        patch: { lines: [{ categoryId: ID, description: "", amount: "1", quantity: "1".repeat(41), unitPrice: "1" }] },
      }),
      await removeExpenseFileAction({ id: ID, documentId: "nope", reason: "x" }),
      await previewExpenseAction({ id: "nope" }),
      await submitExpenseAction({ id: "nope" }),
    ];
    for (const result of bad) expect(result).toEqual(INVALID);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("expense actions against the database", () => {
  it("drafts, previews and submits a complete expense through the actions", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);

      const created = await createExpenseDraftAction();
      if (!created.ok) throw new Error("create failed");
      const id = created.id;

      expect(await submitExpenseAction({ id })).toEqual({
        ok: false,
        message: "กรอกข้อมูลให้ครบก่อน ยังขาด: ผู้รับเงิน, วันที่, รายการ",
      });
      const early = await previewExpenseAction({ id });
      expect(early).toMatchObject({ ok: true, preview: { missing: ["payee", "expenseDate", "lines"] } });

      expect(
        await saveExpenseDraftAction({
          id,
          patch: {
            payee: "ร้านวัสดุ",
            expenseDate: today(),
            lines: [{ categoryId: w.categoryId, description: "ค่าของ", amount: "1500.00" }],
          },
        }),
      ).toEqual({ ok: true });
      expect(await submitExpenseAction({ id })).toEqual({
        ok: false,
        message: "กรุณาแนบหลักฐาน หรือเลือก ไม่มีหลักฐาน แล้วบอกเหตุผล",
      });

      await saveExpenseDraftAction({ id, patch: { noEvidenceReason: "ร้านไม่ออกใบเสร็จ" } });
      const ready = await previewExpenseAction({ id });
      expect(ready).toMatchObject({ ok: true, preview: { total: "1500.00", missing: [], flags: ["no_evidence"] } });
      expect(await submitExpenseAction({ id })).toEqual({ ok: true });
      expect((await expenses.get(tx, me, id)).status).toBe("pending_review");

      // ส่งแล้วแก้ร่างไม่ได้
      expect(await saveExpenseDraftAction({ id, patch: { payee: "แก้ทีหลัง" } })).toEqual({
        ok: false,
        message: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
      });
    });
  });

  it("a line's quantity and unit price reach the module, and an amount that does not match is refused", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w);
      const line = (amount: string) => [{ categoryId: w.categoryId, description: "ค่าของ", quantity: "2.5", unitPrice: "120.00", amount }];

      expect(await saveExpenseDraftAction({ id, patch: { lines: line("300.00") } })).toEqual({ ok: true });
      expect((await expenses.get(tx, me, id)).lines[0]).toMatchObject({ quantity: "2.5", unitPrice: "120.00", amount: "300.00" });
      expect((await saveExpenseDraftAction({ id, patch: { lines: line("299.00") } })).ok).toBe(false);
    });
  });

  it("submit does not consult approval limits", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w);
      const limits = vi.spyOn(settings, "requirementFor").mockRejectedValue(new SettingsError("NO_LIMITS", "No limits"));

      expect(await submitExpenseAction({ id })).toEqual({ ok: true });
      expect(limits).not.toHaveBeenCalled();
      expect((await expenses.get(tx, me, id)).status).toBe("pending_review");
    });
  });

  it("DUPLICATE_UNACKNOWLEDGED maps to a Thai message and goes through with the reason", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const same = { payee: "ร้านซ้ำ", vendorRef: `DUP-${randomUUID().slice(0, 8)}`, amount: "800.00" };
      const first = await draftExpense(tx, me, w, same);
      expect(await submitExpenseAction({ id: first })).toEqual({ ok: true });
      const second = await draftExpense(tx, me, w, same);

      const preview = await previewExpenseAction({ id: second });
      expect(preview).toMatchObject({ ok: true, preview: { flags: ["duplicate"] } });
      expect(await submitExpenseAction({ id: second })).toEqual({
        ok: false,
        message: "พบรายการที่อาจซ้ำกัน กรุณาบอกเหตุผลที่ยืนยันว่าไม่ซ้ำ",
      });
      await saveExpenseDraftAction({ id: second, patch: { duplicateAckReason: "ซื้อคนละครั้ง" } });
      expect(await submitExpenseAction({ id: second })).toEqual({ ok: true });
    });
  });

  it("removing a file needs the reason, works on own drafts, and another maker gets not-found", async () => {
    const me = maker();
    state.requireActor.mockResolvedValue(me);
    await withRollback(async (tx) => {
      state.withTransaction.mockImplementation(async (fn: (tx: Tx) => unknown) => fn(tx));
      const w = await world(tx);
      const id = await draftExpense(tx, me, w, { withFile: false });
      const { documentId } = await expenses.attachFile(tx, me, id, { kind: "receipt", file: { name: "a.pdf", bytes: pdf() } });

      expect(await removeExpenseFileAction({ id, documentId, reason: "  " })).toEqual({ ok: false, message: "กรุณากรอกเหตุผล" });
      expect(await removeExpenseFileAction({ id, documentId, reason: "ถ่ายผิดใบ" })).toEqual({ ok: true });
      expect((await expenses.get(tx, me, id)).files).toHaveLength(0);

      state.requireActor.mockResolvedValue(maker());
      expect(await removeExpenseFileAction({ id, documentId, reason: "x" })).toEqual({ ok: false, message: "ไม่พบรายการนี้ในระบบ" });
      state.requireActor.mockResolvedValue(checker());
      expect(await removeExpenseFileAction({ id, documentId, reason: "x" })).toEqual(FORBIDDEN);
    });
  });
});
