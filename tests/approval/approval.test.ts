import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { approval } from "@/modules/approval";
import type { Action, Path } from "@/modules/approval";
import { list as listAudit } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { disconnect, withRollback } from "../helpers/db";

afterAll(async () => {
  await disconnect();
});

const actor = (roles: Actor["roles"], approverTier?: number): Actor => ({
  id: randomUUID(),
  roles,
  ...(approverTier === undefined ? {} : { approverTier }),
});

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
  it("path B reaches posted through review, without an approver or a limit", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId, recordId } = await open(tx, "B", maker);

      expect(await approval.statusOf(tx, "expense", recordId)).toEqual({ caseId, status: "draft", round: 1, path: "B" });
      expect(await act(tx, caseId, "submit", maker)).toEqual({ status: "pending_review", round: 1 });
      expect(await act(tx, caseId, "review", checker)).toEqual({ status: "approved", round: 1 });
      expect(await act(tx, caseId, "post", maker)).toEqual({ status: "posted", round: 1 });

      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.requirement).toBeNull();
      const steps = await tx.approvalStep.findMany({ where: { caseId } });
      expect(steps.map((s) => s.action).sort()).toEqual(["post", "review", "submit"]);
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

  it("submitting on path B succeeds when no approval limits exist and stores no requirement", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker, "100.00");
      expect(
        await approval.act(tx, {
          caseId,
          action: "submit",
          actor: maker,
          snapshot: { amount: "100.00", at: new Date("2000-01-01T00:00:00Z") },
        }),
      ).toEqual({ status: "pending_review", round: 1 });
      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.requirement).toBeNull();
      expect(stored.amount.toFixed(2)).toBe("100.00");
    });
  });

  it("sendBack from review starts a new round, and the next review still ends at approved", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId } = await open(tx, "B", maker, "30000.00");

      await act(tx, caseId, "submit", maker);
      expect(await act(tx, caseId, "sendBack", checker, "ข้อมูลไม่ครบ")).toEqual({ status: "draft", round: 2 });
      await act(tx, caseId, "submit", maker);
      expect(await act(tx, caseId, "review", checker)).toEqual({ status: "approved", round: 2 });
      expect((await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } })).requirement).toBeNull();
    });
  });

  it("a snapshot on submit stores the new amount and never a requirement", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker, "4000.00");

      await approval.act(tx, {
        caseId,
        action: "submit",
        actor: maker,
        snapshot: { amount: "90000.00", at: new Date() },
      });
      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.amount.toFixed(2)).toBe("90000.00");
      expect(stored.requirement).toBeNull();
    });
  });

  it("submit without a snapshot keeps the amount of the case and stores no requirement", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const { caseId } = await open(tx, "B", maker, "30000.00");
      await act(tx, caseId, "submit", maker);
      const stored = await tx.approvalCase.findUniqueOrThrow({ where: { id: caseId } });
      expect(stored.amount.toFixed(2)).toBe("30000.00");
      expect(stored.requirement).toBeNull();
    });
  });

  it("enforces segregation of duties and ownership", async () => {
    await withRollback(async (tx) => {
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

  it("listByStatus returns a reviewed path B case as approved, not pending approval", async () => {
    await withRollback(async (tx) => {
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
      expect((await approval.listByStatus(tx, "pending_approval")).some((row) => row.id === caseId)).toBe(false);
      expect((await approval.listByStatus(tx, "approved")).some((row) => row.id === caseId)).toBe(true);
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
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId, recordId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "sendBack", checker, "ขอเอกสารเพิ่ม");

      const history = await approval.historyOf(tx, "expense", recordId);
      expect(history.map((h) => [h.round, h.action, h.reason])).toEqual([
        [1, "submit", null],
        [1, "sendBack", "ขอเอกสารเพิ่ม"],
      ]);
      expect(history[0]?.actorId).toBe(maker.id);
      expect(await approval.historyOf(tx, "expense", randomUUID())).toEqual([]);
    });
  });

  it("another checker can reject an approved record, and the reviewer of the round cannot", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const other = actor(["checker"]);
      const { caseId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "review", checker);

      await expectCode(act(tx, caseId, "reject", checker, "ผู้ขายยกเลิก"), "SAME_AS_REVIEWER");
      await expectCode(act(tx, caseId, "reject", other), "REASON_REQUIRED");
      expect(await act(tx, caseId, "reject", other, "ผู้ขายยกเลิก")).toEqual({ status: "rejected", round: 1 });
      await expectCode(act(tx, caseId, "post", maker), "ILLEGAL_TRANSITION");
    });
  });

  it("writes an audit row for every action", async () => {
    await withRollback(async (tx) => {
      const maker = actor(["maker"]);
      const checker = actor(["checker"]);
      const { caseId } = await open(tx, "B", maker);
      await act(tx, caseId, "submit", maker);
      await act(tx, caseId, "sendBack", checker, "ขอเอกสารเพิ่ม");

      const rows = await listAudit(tx, { entityType: "approval_case", entityId: caseId });
      expect(rows.map((row) => row.action)).toEqual(["open", "submit", "sendBack"]);
      expect(rows[2]).toMatchObject({ actorId: checker.id, reason: "ขอเอกสารเพิ่ม" });
      expect(rows[2]?.before).toEqual({ status: "pending_review", round: 1 });
      expect(rows[2]?.after).toEqual({ status: "draft", round: 2 });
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
        const maker = actor(["maker"]);
        const { caseId } = await open(tx, "B", maker);
        await act(tx, caseId, "submit", maker);
        await tx.$executeRawUnsafe(`UPDATE approval_cases SET amount = 1 WHERE id = '${caseId}'`);
      }),
    ).rejects.toThrow(/locked/);
    await expect(
      withRollback(async (tx) => {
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
        const maker = actor(["maker"]);
        const { caseId } = await open(tx, "B", maker);
        await act(tx, caseId, "submit", maker);
        await act(tx, caseId, "review", actor(["checker"]));
        await tx.$executeRawUnsafe(`UPDATE approval_cases SET status = 'draft' WHERE id = '${caseId}'`);
      }),
    ).rejects.toThrow(/approved/);
  });

  it("rejects an unknown status, path or action", async () => {
    await expect(
      withRollback(async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO approval_cases (id, record_type, record_id, path, status, round, maker_id, amount, created_at, updated_at)
           VALUES (gen_random_uuid(), 'expense', 'x', 'Z', 'draft', 1, gen_random_uuid(), 1, now(), now())`,
        );
      }),
    ).rejects.toThrow();
  });
});
