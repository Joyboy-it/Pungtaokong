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

import { actOnExpenseAction, payExpenseAction, requestExpenseReversalAction } from "@/app/(app)/app/(guarded)/expenses/actions";
import { actOnReversalAction } from "@/app/(app)/app/(guarded)/reversal-actions";
import { prisma } from "@/lib/db";
import { expenses } from "@/modules/expenses";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { disconnect } from "../helpers/db";
import {
  approvedExpense,
  approver,
  cashPayment,
  checker,
  draftExpense,
  maker,
  pdf,
  tempDocumentStorage,
  today,
  world,
} from "../helpers/expenses";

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

/** รันในธุรกรรมที่ย้อนกลับ โดยให้ server action ใช้ธุรกรรมเดียวกัน */
async function inWorld(fn: (tx: Tx, w: Awaited<ReturnType<typeof world>>, as: (by: Actor) => void) => Promise<void>, opts?: Parameters<typeof world>[1]) {
  await withRollback(async (tx) => {
    state.withTransaction.mockImplementation(async (work: (tx: Tx) => unknown) => work(tx));
    const w = await world(tx, opts);
    await fn(tx, w, (by) => state.requireActor.mockResolvedValue(by));
  });
}

describe("work actions without permission or with bad input", () => {
  const all = () => [
    actOnExpenseAction({ id: ID, action: "review" }),
    payExpenseAction({ id: ID, payment: { paidOn: today(), financialAccountId: ID, method: "cash" } }),
    requestExpenseReversalAction({ id: ID, reason: "x" }),
    actOnReversalAction({ id: ID, action: "review" }),
  ];

  it("returns the sign-in message and opens no transaction without a session", async () => {
    state.requireActor.mockRejectedValue(new IdentityError("UNAUTHENTICATED", "Sign-in required"));
    for (const result of await Promise.all(all())) expect(result).toEqual({ ok: false, message: "กรุณาเข้าสู่ระบบอีกครั้ง" });
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("blocks a user with no role in the process before any transaction", async () => {
    state.requireActor.mockResolvedValue({ id: randomUUID(), roles: ["system_admin"] } satisfies Actor);
    for (const result of await Promise.all(all())) expect(result).toEqual(FORBIDDEN);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("only a maker may pay out or request a cancellation at the door", async () => {
    state.requireActor.mockResolvedValue(checker());
    expect(await payExpenseAction({ id: ID, payment: { paidOn: today(), financialAccountId: ID, method: "cash" } })).toEqual(FORBIDDEN);
    expect(await requestExpenseReversalAction({ id: ID, reason: "x" })).toEqual(FORBIDDEN);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });

  it("rejects malformed input before any transaction", async () => {
    state.requireActor.mockResolvedValue(maker());
    const bad = [
      await actOnExpenseAction({ id: "nope", action: "review" }),
      await actOnExpenseAction({ id: ID, action: "pay" as never }),
      await payExpenseAction({ id: ID, payment: { paidOn: "yesterday", financialAccountId: ID, method: "cash" } }),
      await payExpenseAction({ id: ID, payment: { paidOn: today(), financialAccountId: "x", method: "cash" } }),
      await payExpenseAction({ id: ID, payment: { paidOn: today(), financialAccountId: ID, method: "card" as never } }),
      await requestExpenseReversalAction({ id: "nope", reason: "x" }),
      await actOnReversalAction({ id: "nope", action: "review" }),
      await actOnReversalAction({ id: ID, action: "cancel" as never }),
    ];
    for (const result of bad) expect(result).toEqual(INVALID);
    expect(state.withTransaction).not.toHaveBeenCalled();
  });
});

describe("work actions against the database", () => {
  it("takes an expense from review to paid, one person per step", async () => {
    const owner = maker();
    await inWorld(async (tx, w, as) => {
      const id = await draftExpense(tx, owner, w, { amount: "1500.00" });
      await expenses.act(tx, owner, id, "submit");

      as(owner);
      expect((await actOnExpenseAction({ id, action: "review" })).ok).toBe(false); // ผู้บันทึกตรวจเองไม่ได้
      as(checker());
      expect(await actOnExpenseAction({ id, action: "review" })).toEqual({ ok: true });
      for (let i = 0; i < 3 && (await expenses.get(tx, owner, id)).status !== "approved"; i++) {
        as(approver());
        expect(await actOnExpenseAction({ id, action: "approve" })).toEqual({ ok: true });
      }
      expect((await expenses.get(tx, owner, id)).status).toBe("approved");

      as(owner);
      const { payment } = cashPayment(w);
      expect(await payExpenseAction({ id, payment })).toEqual({ ok: true, warnings: [] });
      expect((await expenses.get(tx, owner, id)).status).toBe("posted");
      expect((await payExpenseAction({ id, payment })).ok).toBe(false); // จ่ายซ้ำไม่ได้
    });
  });

  it("send back and reject need a reason, and cancel works only on the maker's own draft", async () => {
    const owner = maker();
    await inWorld(async (tx, w, as) => {
      const id = await draftExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "submit");
      as(checker());
      expect(await actOnExpenseAction({ id, action: "sendBack", reason: "   " })).toMatchObject({ ok: false });
      expect(await actOnExpenseAction({ id, action: "sendBack", reason: "แนบใบเสร็จใหม่" })).toEqual({ ok: true });
      expect((await expenses.get(tx, owner, id)).status).toBe("draft");

      as(owner);
      expect(await actOnExpenseAction({ id, action: "cancel", reason: "ไม่ใช้แล้ว" })).toEqual({ ok: true });
      expect((await expenses.get(tx, owner, id)).status).toBe("cancelled");
    });
  });

  it("transfer needs payment proof, and low general funds are returned as a warning after paying", async () => {
    const owner = maker();
    await inWorld(
      async (tx, w, as) => {
        const id = await approvedExpense(tx, owner, w, { amount: "1000.00" });
        as(owner);
        const transfer = { paidOn: today(), financialAccountId: w.bankAccountId, method: "transfer" as const };
        expect(await payExpenseAction({ id, payment: transfer })).toMatchObject({ ok: false });

        await expenses.attachFile(tx, owner, id, { kind: "payment_proof", file: { name: "สลิป.pdf", bytes: pdf() } });
        expect(await payExpenseAction({ id, payment: { ...transfer, financialAccountId: w.financialAccountId } })).toEqual({
          ok: true,
          warnings: ["ACCOUNT_BALANCE_LOW"],
        });
      },
      { general: "500.00" },
    );
  });

  it("requests a cancellation and walks it through review and approval; the requester cannot review it", async () => {
    const owner = maker();
    await inWorld(async (tx, w, as) => {
      const id = await approvedExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "pay", cashPayment(w));

      as(owner);
      expect(await requestExpenseReversalAction({ id, reason: "" })).toMatchObject({ ok: false });
      expect(await requestExpenseReversalAction({ id, reason: "จ่ายผิดคน" })).toEqual({ ok: true });
      expect(await requestExpenseReversalAction({ id, reason: "ซ้ำ" })).toMatchObject({ ok: false }); // มีคำขอค้างอยู่แล้ว

      const reversal = (await reversals.list(tx, { sourceType: "expense", sourceId: id }))[0];
      if (!reversal) throw new Error("no reversal");
      expect((await actOnReversalAction({ id: reversal.id, action: "review" })).ok).toBe(false);

      as(checker());
      expect(await actOnReversalAction({ id: reversal.id, action: "sendBack", reason: "ระบุให้ชัด" })).toEqual({ ok: true });
      as(owner);
      expect(await actOnReversalAction({ id: reversal.id, action: "submit", reason: "จ่ายผิดคน ขอยกเลิก" })).toEqual({ ok: true });
      expect((await reversals.get(tx, reversal.id))?.status).toBe("pending_review");
    });
  });
});
