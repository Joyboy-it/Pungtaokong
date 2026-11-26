import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action, Path } from "@/modules/approval";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { settings } from "@/modules/settings";
import type { LimitRow } from "@/modules/settings";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"], approverTier?: number): Actor => ({
  id: randomUUID(),
  roles,
  ...(approverTier === undefined ? {} : { approverTier }),
});

const ADMIN = actor(["system_admin"]);

const LIMITS: LimitRow[] = [
  { minAmount: "0.00", maxAmount: "5000.00", minTier: 0, requiredApprovals: 1 },
  { minAmount: "5000.01", maxAmount: "20000.00", minTier: 1, requiredApprovals: 1 },
  { minAmount: "20000.01", maxAmount: null, minTier: 2, requiredApprovals: 2 },
];

async function setLimits(tx: Tx, rows: LimitRow[] = LIMITS) {
  await settings.replaceApprovalLimits(tx, ADMIN, rows, "ทดสอบ");
}

async function open(tx: Tx, path: Path, maker: Actor, amount = "10000.00") {
  const recordId = randomUUID();
  const { caseId } = await approval.open(tx, {
    recordType: "expense",
    recordId,
    path,
    amount,
    makerId: maker.id,
  });
  return { caseId, recordId };
}

const act = (tx: Tx, caseId: string, action: Action, by: Actor, reason?: string) =>
  approval.act(tx, { caseId, action, actor: by, reason });

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: "ApprovalError", code });
}

describe("approval flow", () => {
  it("path B reaches posted and writes one step per action", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const approver = actor(["approver"], 1);
      const { caseId, recordId } = await open(tx, "B", maker);

      expect(await approval.statusOf(tx, "expense", recordId)).toEqual({ caseId, status: "draft", round: 1, path: "B" });
      expect(await act(tx, caseId, "submit", maker)).toEqual({ status: "pending_review", round: 1 });
      expect(await act(tx, caseId, "review", checker)).toEqual({ status: "pending_approval", round: 1 });
      expect(await act(tx, caseId, "approve", approver)).toEqual({ status: "approved", round: 1 });
      expect(await act(tx, caseId, "post", maker)).toEqual({ status: "posted", round: 1 });

      const steps = await tx.approvalStep.findMany({ where: { caseId } });
      expect(steps.map((s) => s.action).sort()).toEqual(["approve", "post", "review", "submit"]);
    });
  });

  it("path A is checked then posted without needing approval limits", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId } = await open(tx, "A", maker, "500.00");
      await act(tx, caseId, "submit", maker);
      expect(await act(tx, caseId, "review", checker)).toEqual({ status: "posted", round: 1 });
      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.requirement).toBeNull();
    });
  });

  it("a draft opens without limits, but submitting on path B needs limits that cover the time (NO_LIMITS)", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker, "100.00");
      await expect(
        approval.act(tx, {
          caseId,
          action: "submit",
          actor: maker,
          snapshot: { amount: "100.00", at: new Date("2000-01-01T00:00:00Z") },
        }),
      ).rejects.toMatchObject({
        name: "SettingsError",
        code: "NO_LIMITS",
      });
      // ส่งไม่สำเร็จ ต้องไม่ทิ้งขั้นตอนหรือเปลี่ยนสถานะ
      expect((await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } })).status).toBe("draft");
    });
  });

  it("sendBack starts a new round and clears the approvals of the old round", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const first = actor(["approver"], 2);
      const second = actor(["approver"], 2);
      const { caseId } = await open(tx, "B", maker, "30000.00"); // ต้องอนุมัติ 2 คน ระดับ 2

      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);
      expect(await act(tx, caseId, "approve", first)).toEqual({ status: "pending_approval", round: 1 });
      await expectCode(act(tx, caseId, "approve", first), "ALREADY_APPROVED");

      expect(await act(tx, caseId, "sendBack", second, "ข้อมูลไม่ครบ")).toEqual({ status: "draft", round: 2 });

      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);
      // อนุมัติรอบใหม่ได้อีกครั้ง และยังไม่ครบ 2 คน
      expect(await act(tx, caseId, "approve", first)).toEqual({ status: "pending_approval", round: 2 });
      expect(await act(tx, caseId, "approve", second)).toEqual({ status: "approved", round: 2 });
    });
  });

  it("the requirement locked at submit survives a later change of limits", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const tierOne = actor(["approver"], 1);
      const { caseId } = await open(tx, "B", maker, "10000.00"); // ระดับ 1
      await act(tx, caseId, "submit", maker);

      await settings.replaceApprovalLimits(
        tx,
        ADMIN,
        [{ minAmount: "0.00", maxAmount: null, minTier: 3, requiredApprovals: 3 }],
        "เข้มงวดขึ้น",
      );

      await act(tx, caseId, "review", checker);
      expect(await act(tx, caseId, "approve", tierOne)).toEqual({ status: "approved", round: 1 });
    });
  });

  it("limits changed between open and submit apply at submit", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const tierOne = actor(["approver"], 1);
      const { caseId } = await open(tx, "B", maker, "10000.00");

      await settings.replaceApprovalLimits(
        tx,
        ADMIN,
        [{ minAmount: "0.00", maxAmount: null, minTier: 3, requiredApprovals: 1 }],
        "เข้มงวดขึ้น",
      );

      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);
      await expectCode(act(tx, caseId, "approve", tierOne), "TIER_TOO_LOW");
    });
  });

  it("submit with a snapshot re-reads the requirement for the new amount, every time it is submitted", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const tierTwo = actor(["approver"], 2);
      const { caseId } = await open(tx, "B", maker, "4000.00");

      await approval.act(tx, {
        caseId,
        action: "submit",
        actor: maker,
        snapshot: { amount: "4000.00", at: new Date() },
      });
      expect((await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } })).requirement).toMatchObject({
        minTier: 0,
        requiredApprovals: 1,
      });

      await act(tx, caseId, "review", checker);
      await act(tx, caseId, "sendBack", tierTwo, "ยอดไม่ถูกต้อง");

      await approval.act(tx, {
        caseId,
        action: "submit",
        actor: maker,
        snapshot: { amount: "90000.00", at: new Date() },
      });
      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.amount.toFixed(2)).toBe("90000.00");
      expect(stored.requirement).toMatchObject({ minTier: 2, requiredApprovals: 2 });
    });
  });

  it("submit without a snapshot uses the amount of the case", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker, "30000.00");
      await act(tx, caseId, "submit", maker);
      expect((await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } })).requirement).toMatchObject({
        minTier: 2,
        requiredApprovals: 2,
      });
    });
  });

  it("enforces segregation of duties and ownership", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker", "checker"]);
      const other = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker);

      await expectCode(act(tx, caseId, "submit", other), "NOT_PERMITTED");
      await act(tx, caseId, "submit", maker);
      await expectCode(act(tx, caseId, "review", maker), "SAME_AS_MAKER");
      await expectCode(act(tx, randomUUID(), "submit", maker), "CASE_NOT_FOUND");

      // การกระทำที่ถูกปฏิเสธต้องไม่ทิ้งร่องรอยในขั้นตอน
      const steps = await tx.approvalStep.findMany({ where: { caseId } });
      expect(steps.map((s) => s.action)).toEqual(["submit"]);
      expect((await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } })).status).toBe("pending_review");
    });
  });

  it("opening the same record twice fails with ALREADY_OPEN", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { recordId } = await open(tx, "A", maker, "100.00");
      await expectCode(
        approval.open(tx, { recordType: "expense", recordId, path: "A", amount: "100.00", makerId: maker.id }),
        "ALREADY_OPEN",
      );
    });
  });

  it("statusOf returns null for an unknown record", async () => {
    await withRollback(async (tx) => {
      expect(await approval.statusOf(tx, "expense", randomUUID())).toBeNull();
    });
  });

  it("listByStatus returns cases waiting for review or approval", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);

      const reviewing = await approval.listByStatus(tx, "pending_review");
      expect(reviewing.find((row) => row.id === caseId)).toMatchObject({
        recordType: "expense",
        path: "B",
        status: "pending_review",
        makerId: maker.id,
        amount: "10000.00",
      });

      await act(tx, caseId, "review", checker);
      expect((await approval.listByStatus(tx, "pending_review")).some((row) => row.id === caseId)).toBe(false);
      expect((await approval.listByStatus(tx, "pending_approval")).some((row) => row.id === caseId)).toBe(true);
    });
  });

  it("listByStatus accepts several statuses and filters by recordType", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "A", maker, "100.00");
      const other = await approval.open(tx, {
        recordType: "reversal",
        recordId: randomUUID(),
        path: "A",
        amount: "100.00",
        makerId: maker.id,
      });

      const drafts = await approval.listByStatus(tx, ["draft", "pending_review"], { recordType: "expense" });
      expect(drafts.some((row) => row.id === caseId)).toBe(true);
      expect(drafts.some((row) => row.id === other.caseId)).toBe(false);
    });
  });

  it("statusOfMany returns only the requested records", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const first = await open(tx, "A", maker, "100.00");
      const second = await open(tx, "A", maker, "100.00");
      await open(tx, "A", maker, "100.00");
      await act(tx, second.caseId, "submit", maker);

      const found = await approval.statusOfMany(tx, "expense", [first.recordId, second.recordId, randomUUID()]);
      expect([...found.keys()].sort()).toEqual([first.recordId, second.recordId].sort());
      expect(found.get(first.recordId)).toEqual({
        caseId: first.caseId,
        status: "draft",
        round: 1,
        path: "A",
        makerId: maker.id,
      });
      expect(found.get(second.recordId)?.status).toBe("pending_review");
      expect((await approval.statusOfMany(tx, "expense", [])).size).toBe(0);
    });
  });

  it("historyOf returns the steps in order with reasons", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId, recordId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);
      await act(tx, caseId, "sendBack", actor(["approver"], 1), "ขอเอกสารเพิ่ม");

      const history = await approval.historyOf(tx, "expense", recordId);
      expect(history.map((h) => [h.round, h.action, h.reason])).toEqual([
        [1, "submit", null],
        [1, "review", null],
        [1, "sendBack", "ขอเอกสารเพิ่ม"],
      ]);
      expect(history[0]?.actorId).toBe(maker.id);
      expect(await approval.historyOf(tx, "expense", randomUUID())).toEqual([]);
    });
  });

  it("an approved record can be rejected and then nothing more can happen to it", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const approver = actor(["approver"], 1);
      const { caseId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", actor(["checker"]));
      await act(tx, caseId, "approve", approver);

      await expectCode(act(tx, caseId, "reject", approver), "REASON_REQUIRED");
      expect(await act(tx, caseId, "reject", approver, "ผู้ขายยกเลิก")).toEqual({ status: "rejected", round: 1 });
      await expectCode(act(tx, caseId, "post", maker), "ILLEGAL_TRANSITION");
    });
  });

  it("writes an audit row for every action", async () => {
    await withRollback(async (tx) => {
      await setLimits(tx);
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const approver = actor(["approver"], 1);
      const { caseId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);
      await act(tx, caseId, "sendBack", approver, "ขอเอกสารเพิ่ม");

      const rows = await listAudit(tx, { entityType: "approval_case", entityId: caseId });
      expect(rows.map((row) => row.action)).toEqual(["open", "submit", "review", "sendBack"]);
      expect(rows[3]).toMatchObject({ actorId: approver.id, reason: "ขอเอกสารเพิ่ม" });
      expect(rows[3]?.before).toEqual({ status: "pending_approval", round: 1 });
      expect(rows[3]?.after).toEqual({ status: "draft", round: 2 });
    });
  });
});

describe("database-level protection", () => {
  async function postedCase(tx: Tx) {
    const maker = actor(["maker"]);
    const checker = actor(["checker"]);
    const { caseId } = await open(tx, "A", maker, "100.00");
    await act(tx, caseId, "submit", maker);
    await act(tx, caseId, "review", checker);
    return caseId;
  }

  it("approval_steps is append-only", async () => {
    for (const statement of ["UPDATE approval_steps SET reason = 'tamper'", "DELETE FROM approval_steps"]) {
      await expect(
        withRollback(async (tx) => {
          await postedCase(tx);
          await tx.$executeRawUnsafe(statement);
        }),
        statement,
      ).rejects.toThrow(/append-only/);
    }
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe("TRUNCATE approval_steps");
      }),
    ).rejects.toThrow(/append-only/);
  });

  it("a finished case cannot be changed or deleted", async () => {
    for (const statement of [
      (id: string) => `UPDATE approval_cases SET status = 'draft' WHERE id = '${id}'`,
      (id: string) => `DELETE FROM approval_cases WHERE id = '${id}'`,
    ]) {
      await expect(
        withRollback(async (tx) => {
          const caseId = await postedCase(tx);
          await tx.$executeRawUnsafe(statement(caseId));
        }),
      ).rejects.toThrow(/final|cannot be deleted/);
    }
  });

  it("the identity of a case never changes", async () => {
    for (const set of ["record_id = 'other'", "record_type = 'other'", "path = 'B'", "maker_id = gen_random_uuid()"]) {
      await expect(
        withRollback(async (tx) => {
          const { caseId } = await open(tx, "A", actor(["maker"]), "100.00");
          await tx.$executeRawUnsafe(`UPDATE approval_cases SET ${set} WHERE id = '${caseId}'`);
        }),
        set,
      ).rejects.toThrow(/identity/);
    }
  });

  it("amount and requirement are locked once the case leaves draft", async () => {
    await withRollback(async (tx) => {
      // ยังเป็นร่างอยู่ แก้ยอดได้
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "A", maker, "100.00");
      await tx.$executeRawUnsafe(`UPDATE approval_cases SET amount = 200 WHERE id = '${caseId}'`);
      await act(tx, caseId, "submit", maker);
    });
    await expect(
      withRollback(async (tx) => {
        await setLimits(tx);
        const maker = actor(["maker"]);
        const { caseId } = await open(tx, "B", maker);
        await act(tx, caseId, "submit", maker);
        await tx.$executeRawUnsafe(`UPDATE approval_cases SET amount = 1 WHERE id = '${caseId}'`);
      }),
    ).rejects.toThrow(/locked/);
    await expect(
      withRollback(async (tx) => {
        await setLimits(tx);
        const maker = actor(["maker"]);
        const { caseId } = await open(tx, "B", maker);
        await act(tx, caseId, "submit", maker);
        await tx.$executeRawUnsafe(`UPDATE approval_cases SET requirement = '{"minTier":0,"requiredApprovals":1}' WHERE id = '${caseId}'`);
      }),
    ).rejects.toThrow(/locked/);
  });

  it("an approved case can only move on to posted", async () => {
    await expect(
      withRollback(async (tx) => {
        await setLimits(tx);
        const maker = actor(["maker"]);
        const { caseId } = await open(tx, "B", maker);
        await act(tx, caseId, "submit", maker);
        await act(tx, caseId, "review", actor(["checker"]));
        await act(tx, caseId, "approve", actor(["approver"], 1));
        await tx.$executeRawUnsafe(`UPDATE approval_cases SET status = 'draft' WHERE id = '${caseId}'`);
      }),
    ).rejects.toThrow(/approved/);
  });

  it("rejects an unknown status, path or action", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO approval_cases (id, record_type, record_id, path, status, round, maker_id, amount, created_at, updated_at)
           VALUES (gen_random_uuid(), 'expense', 'x', 'C', 'draft', 1, gen_random_uuid(), 1, now(), now())`,
        );
      }),
    ).rejects.toThrow();
  });
});
