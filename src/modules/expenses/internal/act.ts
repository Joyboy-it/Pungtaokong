import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { approval } from "@/modules/approval";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { ExpenseError } from "./errors";
import { pay } from "./pay";
import { access, totalOf } from "./read";
import { submit } from "./submit";
import { RECORD_TYPE } from "./types";
import type { ExpenseAction, ExpenseWarning, PaymentInput } from "./types";
import type { Status } from "@/modules/approval";

type ActResult = { status: Status; warnings: ExpenseWarning[] };

async function run(
  tx: Tx,
  actor: Actor,
  id: string,
  action: ExpenseAction,
  i: { reason?: string; payment?: PaymentInput },
): Promise<ActResult> {
  const { row, state } = await access(tx, actor, id);

  if (action === "submit") {
    if (row.makerId !== actor.id) throw new ExpenseError("FORBIDDEN", "Only the owner may submit this expense");
    return { ...(await submit(tx, actor, row, state)), warnings: [] };
  }
  if (action === "pay") return pay(tx, actor, row, state, i.payment);

  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "approve" && result.status === "approved" && row.purposeId) {
    await treasury.commit(tx, {
      purposeId: row.purposeId,
      sourceType: RECORD_TYPE,
      sourceId: id,
      amount: toDb(totalOf(row)),
      actorId: actor.id,
    });
  }
  if (action === "reject") await treasury.release(tx, RECORD_TYPE, id, actor.id);
  return { status: result.status, warnings: [] };
}

/**
 * ทุกคำสั่งทำใน SAVEPOINT: ถ้าขั้นใดล้ม (เช่น เงินของวัตถุประสงค์ไม่พอตอนอนุมัติ) สถานะการอนุมัติและผลข้างเคียงทั้งหมดย้อนกลับ
 * แม้ผู้เรียกจะห่อด้วย transaction ของตัวเองแล้วจับ error ไว้
 */
export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: ExpenseAction,
  i: { reason?: string; payment?: PaymentInput } = {},
): Promise<ActResult> {
  await tx.$executeRaw`SAVEPOINT expense_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT expense_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT expense_act`;
    throw error;
  }
}

export async function requestReversal(
  tx: Tx,
  by: Actor,
  id: string,
  reason: string,
): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId) {
    throw new ExpenseError("NOT_POSTED", "Only a posted expense can be reversed");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: RECORD_TYPE,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: toDb(totalOf(row)),
    reason,
  });
  return { reversalId };
}
