import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { expenses } from "@/modules/expenses";
import { createUser } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";
import { actor, checker, daysAgo, draftExpense, maker, today, tempDocumentStorage, world } from "../helpers/expenses";
import { FINANCE } from "../helpers/treasury";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

const BOARD = () => actor(["board"]);
const SYSADMIN = (): Actor => ({ id: randomUUID(), roles: ["system_admin"] });

async function expectNotFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ name: "ExpenseError", code: "NOT_FOUND" });
}

describe("expense visibility", () => {
  it("maker sees only own expenses, checker and board see all non-drafts, nobody sees another user's draft, system_admin sees none", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const alice = maker();
      const bob = maker();

      const aliceDraft = await draftExpense(tx, alice, w);
      const aliceSubmitted = await draftExpense(tx, alice, w);
      await expenses.act(tx, alice, aliceSubmitted, "submit");
      const bobSubmitted = await draftExpense(tx, bob, w);
      await expenses.act(tx, bob, bobSubmitted, "submit");

      // ร่าง: เจ้าของเท่านั้น แม้เป็นผู้ตรวจ กรรมการ หรือผู้ดูแลเงิน
      expect((await expenses.get(tx, alice, aliceDraft)).status).toBe("draft");
      for (const other of [bob, checker(), BOARD(), FINANCE, SYSADMIN()]) {
        await expectNotFound(expenses.get(tx, other, aliceDraft));
      }

      // หลังส่งตรวจ
      expect((await expenses.get(tx, alice, aliceSubmitted)).status).toBe("pending_review");
      await expectNotFound(expenses.get(tx, bob, aliceSubmitted));
      for (const reader of [checker(), BOARD(), FINANCE, actor(["approver"], 1)]) {
        expect((await expenses.get(tx, reader, aliceSubmitted)).id).toBe(aliceSubmitted);
        expect((await expenses.get(tx, reader, bobSubmitted)).id).toBe(bobSubmitted);
      }
      await expectNotFound(expenses.get(tx, SYSADMIN(), aliceSubmitted));

      const idsFor = async (by: Actor) => (await expenses.list(tx, by, { page: 1 })).rows.map((r) => r.id);
      const asAlice = await idsFor(alice);
      expect(asAlice).toEqual(expect.arrayContaining([aliceDraft, aliceSubmitted]));
      expect(asAlice).not.toContain(bobSubmitted);
      const asChecker = await idsFor(checker());
      expect(asChecker).toEqual(expect.arrayContaining([aliceSubmitted, bobSubmitted]));
      expect(asChecker).not.toContain(aliceDraft);
      expect(await idsFor(SYSADMIN())).toEqual([]);
    });
  });

  it("system_admin cannot open files or preview", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const id = await draftExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "submit");
      await expectNotFound(expenses.preview(tx, SYSADMIN(), id));
      await expectNotFound(expenses.requestReversal(tx, SYSADMIN(), id, "x"));
    });
  });

  it("list paginates 10 per page and filters by status and date range", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const owner = maker();
      const ids: string[] = [];
      for (let i = 0; i < 12; i++) {
        ids.push(await draftExpense(tx, owner, w, { expenseDate: daysAgo(i % 4) }));
      }
      const submittedIds = ids.slice(0, 3);
      for (const id of submittedIds) await expenses.act(tx, owner, id, "submit");

      const first = await expenses.list(tx, owner, { page: 1 });
      const second = await expenses.list(tx, owner, { page: 2 });
      expect(first.total).toBe(12);
      expect(first.rows).toHaveLength(10);
      expect(second.rows).toHaveLength(2);
      expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(12);

      const pending = await expenses.list(tx, owner, { status: ["pending_review"] });
      expect(pending.total).toBe(3);
      expect(pending.rows.map((r) => r.id).sort()).toEqual([...submittedIds].sort());

      const range = await expenses.list(tx, owner, { from: daysAgo(1), to: daysAgo(1) });
      expect(range.rows.length).toBeGreaterThan(0);
      expect(range.rows.every((r) => r.expenseDate === daysAgo(1))).toBe(true);
      const none = await expenses.list(tx, owner, { from: "2000-01-01", to: "2000-01-02" });
      expect(none).toMatchObject({ rows: [], total: 0 });
    });
  });

  it("rows carry the total, the maker name and flags", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const tag = randomUUID().slice(0, 8);
      const user = await createUser(tx, { id: randomUUID(), roles: ["system_admin"] }, {
        name: `สมชาย ${tag}`,
        email: `m-${tag}@test.invalid`,
        password: "correct horse battery staple",
      });
      const owner: Actor = { id: user.userId, roles: ["maker"] };
      const id = await draftExpense(tx, owner, w, { amount: "250.50", withFile: false, noEvidenceReason: "ไม่มีใบเสร็จ" });
      await expenses.act(tx, owner, id, "submit");
      const row = (await expenses.list(tx, owner)).rows.find((r) => r.id === id);
      expect(row).toMatchObject({
        total: "250.50",
        makerName: `สมชาย ${tag}`,
        flags: ["no_evidence"],
        status: "pending_review",
        expenseDate: today(),
        docNumber: null,
      });
    });
  });

  it("get exposes history with actor names and reasons", async () => {
    await withRollback(async (tx) => {
      const w = await world(tx);
      const tag = randomUUID().slice(0, 8);
      const admin: Actor = { id: randomUUID(), roles: ["system_admin"] };
      const makerUser = await createUser(tx, admin, { name: `ผู้ทำ ${tag}`, email: `m-${tag}@test.invalid`, password: "correct horse battery staple" });
      const checkerUser = await createUser(tx, admin, { name: `ผู้ตรวจ ${tag}`, email: `c-${tag}@test.invalid`, password: "correct horse battery staple" });
      const owner: Actor = { id: makerUser.userId, roles: ["maker"] };
      const reviewer: Actor = { id: checkerUser.userId, roles: ["checker"] };

      const id = await draftExpense(tx, owner, w);
      await expenses.act(tx, owner, id, "submit");
      await expenses.act(tx, reviewer, id, "sendBack", { reason: "ขอใบเสร็จตัวจริง" });

      const detail = await expenses.get(tx, owner, id);
      expect(detail.history.map((h) => [h.round, h.action, h.actorName, h.reason])).toEqual([
        [1, "submit", `ผู้ทำ ${tag}`, null],
        [1, "sendBack", `ผู้ตรวจ ${tag}`, "ขอใบเสร็จตัวจริง"],
      ]);
      expect(detail.files).toHaveLength(1);
      expect(detail.makerName).toBe(`ผู้ทำ ${tag}`);
    });
  });
});
