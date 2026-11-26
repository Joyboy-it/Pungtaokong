import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { reversals } from "@/modules/reversals";
import { disconnect, withRollback } from "../helpers/db";
import { ensureSystemChart } from "../helpers/chart";
import { setTestLimits } from "../helpers/limits";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"], approverTier?: number): Actor => ({
  id: randomUUID(),
  roles,
  ...(approverTier === undefined ? {} : { approverTier }),
});

async function expectCode(promise: Promise<unknown>, name: string, code: string) {
  await expect(promise).rejects.toMatchObject({ name, code });
}

/** รายการสมุดรายวันต้นทาง: เงินเข้า 1,000.00 */
async function sourceEntry(tx: Tx) {
  await ensureSystemChart(tx);
  const sourceId = randomUUID();
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: "test",
      sourceId,
      occurredOn: "2026-11-01",
      lines: [
        { accountKey: "CASH", debit: "1000.00" },
        { accountKey: "OPENING_BALANCE_EQUITY", credit: "1000.00" },
      ],
    },
    randomUUID(),
  );
  return { sourceId, entryId };
}

const request = (tx: Tx, by: Actor, s: { sourceId: string; entryId: string }, reason = "บันทึกผิด") =>
  reversals.request(tx, by, { sourceType: "test", sourceId: s.sourceId, entryId: s.entryId, amount: "1000.00", reason });

describe("reversals", () => {
  it("request opens and submits in one command and lands in pending_review", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source);

      const row = await reversals.get(tx, id);
      expect(row).toMatchObject({
        id,
        sourceType: "test",
        sourceId: source.sourceId,
        entryId: source.entryId,
        amount: "1000.00",
        reason: "บันทึกผิด",
        makerId: maker.id,
        docNumber: null,
        status: "pending_review",
        round: 1,
        postedAt: null,
      });
      const audit = await listAudit(tx, { entityType: "reversal", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["request"]);
    });
  });

  it("request without record.create gets FORBIDDEN", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      await expectCode(request(tx, actor(["checker"]), source), "ReversalError", "FORBIDDEN");
    });
  });

  it("blank reason gets REASON_REQUIRED and unknown entry gets NOT_FOUND", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      await expectCode(request(tx, actor(["maker"]), source, "   "), "ReversalError", "REASON_REQUIRED");
      await expectCode(
        reversals.request(tx, actor(["maker"]), { sourceType: "test", sourceId: source.sourceId, entryId: source.entryId, amount: "0.00", reason: "x" }),
        "ReversalError",
        "INVALID",
      );
      await expectCode(
        request(tx, actor(["maker"]), { sourceId: source.sourceId, entryId: randomUUID() }),
        "ReversalError",
        "NOT_FOUND",
      );
    });
  });

  it("second request while one is open gets ALREADY_REQUESTED", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      await request(tx, actor(["maker"]), source);
      await expectCode(request(tx, actor(["maker"]), source), "ReversalError", "ALREADY_REQUESTED");
    });
  });

  it("full flow review → approve → post nets the source entry to zero and issues REV-YYYY-NNNN", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const approver = actor(["approver"], 1);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source);

      expect(await reversals.act(tx, checker, id, "review")).toEqual({ status: "pending_approval" });
      expect(await reversals.act(tx, approver, id, "approve")).toEqual({ status: "approved" });
      expect(await reversals.act(tx, maker, id, "post")).toEqual({ status: "posted" });

      const row = await reversals.get(tx, id);
      expect(row?.docNumber).toMatch(/^REV-\d{4}-\d{4}$/);
      expect(row?.postedAt).toBeInstanceOf(Date);
      expect(row?.status).toBe("posted");

      const lines = await tx.journalLine.findMany({
        where: { entry: { OR: [{ id: source.entryId }, { reversesId: source.entryId }] } },
      });
      expect(lines).toHaveLength(4);
      const netByAccount = new Map<string, Decimal>();
      for (const line of lines) {
        const net = netByAccount.get(line.accountId) ?? new Decimal(0);
        netByAccount.set(line.accountId, net.plus(line.debit.toString()).minus(line.credit.toString()));
      }
      expect([...netByAccount.values()].every((net) => net.isZero())).toBe(true);

      expect(await reversals.isReversed(tx, "test", source.sourceId)).toBe(true);
      const audit = await listAudit(tx, { entityType: "reversal", entityId: id });
      expect(audit.map((a) => a.action)).toEqual(["request", "post"]);
    });
  });

  it("post by the same user who requested is allowed", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source);
      await reversals.act(tx, actor(["checker"]), id, "review");
      await reversals.act(tx, actor(["approver"], 1), id, "approve");
      expect(await reversals.act(tx, maker, id, "post")).toEqual({ status: "posted" });
    });
  });

  it("reviewer same as requester gets SAME_AS_MAKER", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const both = actor(["maker", "checker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, both, source);
      await expectCode(reversals.act(tx, both, id, "review"), "ApprovalError", "SAME_AS_MAKER");
    });
  });

  it("sendBack then submit with a new reason updates the reason", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source, "เหตุผลแรก");
      await reversals.act(tx, actor(["checker"]), id, "sendBack", { reason: "ขอรายละเอียดเพิ่ม" });
      expect((await reversals.get(tx, id))?.status).toBe("draft");

      await expectCode(reversals.act(tx, maker, id, "submit", { reason: "  " }), "ReversalError", "REASON_REQUIRED");
      expect(await reversals.act(tx, maker, id, "submit", { reason: "เหตุผลใหม่ละเอียดขึ้น" })).toEqual({
        status: "pending_review",
      });
      const row = await reversals.get(tx, id);
      expect(row).toMatchObject({ reason: "เหตุผลใหม่ละเอียดขึ้น", round: 2 });
      const audit = await listAudit(tx, { entityType: "reversal", entityId: id });
      expect(audit.map((a) => a.action)).toContain("update");
    });
  });

  it("rejected request allows a new request", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, actor(["maker"]), source);
      await reversals.act(tx, actor(["checker"]), id, "review");
      await reversals.act(tx, actor(["approver"], 1), id, "reject", { reason: "ไม่เห็นด้วย" });
      expect((await reversals.get(tx, id))?.status).toBe("rejected");
      const again = await request(tx, actor(["maker"]), source);
      expect(again.id).not.toBe(id);
      expect(await reversals.isReversed(tx, "test", source.sourceId)).toBe(false);
    });
  });

  it("after a posted reversal request gets ALREADY_REVERSED and isReversed is true", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source);
      await reversals.act(tx, actor(["checker"]), id, "review");
      await reversals.act(tx, actor(["approver"], 1), id, "approve");
      await reversals.act(tx, maker, id, "post");
      await expectCode(request(tx, maker, source), "ReversalError", "ALREADY_REVERSED");
    });
  });

  it("list filters by source and status", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const first = await sourceEntry(tx);
      const second = await sourceEntry(tx);
      const a = await request(tx, maker, first);
      const b = await request(tx, maker, second);
      await reversals.act(tx, actor(["checker"]), b.id, "review");

      const bySource = await reversals.list(tx, { sourceType: "test", sourceId: first.sourceId });
      expect(bySource.map((r) => r.id)).toEqual([a.id]);
      const pendingApproval = await reversals.list(tx, { sourceType: "test", status: ["pending_approval"] });
      expect(pendingApproval.map((r) => r.id)).toContain(b.id);
      expect(pendingApproval.map((r) => r.id)).not.toContain(a.id);
    });
  });

  // ข้อมูลที่ commit จริงลบไม่ได้ (สมุดรายวัน รายการกลับ วงเงิน) จึงตรวจว่าล็อกถูกถือไว้ใน transaction เดียวกับคำขอ
  // และพึ่งการกันของ PostgreSQL ว่าอีก transaction ที่ขอล็อกเดียวกันต้องรอ
  it("a request holds an advisory lock for its source until the transaction ends", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      const before = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*)::bigint AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()`;
      await request(tx, actor(["maker"]), source);
      const after = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*)::bigint AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()`;
      expect(Number(after[0]?.n)).toBeGreaterThan(Number(before[0]?.n));
    });
  });

  it("raw UPDATE on a posted reversal fails, and no reversal can be deleted", async () => {
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const maker = actor(["maker"]);
      const source = await sourceEntry(tx);
      const { id } = await request(tx, maker, source);
      await reversals.act(tx, actor(["checker"]), id, "review");
      await reversals.act(tx, actor(["approver"], 1), id, "approve");
      await reversals.act(tx, maker, id, "post");
      await expect(tx.$executeRawUnsafe("UPDATE reversals SET reason = 'tamper'")).rejects.toThrow(/posted and cannot be changed/);
    });
    await withRollback(async (tx) => {
      await setTestLimits(tx);
      const source = await sourceEntry(tx);
      await request(tx, actor(["maker"]), source);
      await expect(tx.$executeRawUnsafe("DELETE FROM reversals")).rejects.toThrow(/cannot be deleted/);
    });
  });
});
