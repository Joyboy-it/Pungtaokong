import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { approval } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { documents } from "@/modules/documents";
import type { Actor } from "@/modules/identity";
import { isBackdated, toDay } from "./days";
import { findDuplicates } from "./duplicates";
import { ExpenseError } from "./errors";
import { access, flagsOf, totalOf } from "./read";
import type { ExpenseDbRow } from "./read";
import { RECORD_TYPE } from "./types";
import type { ExpenseFlag, ExpensePreview } from "./types";

function missingFields(row: ExpenseDbRow): string[] {
  return [
    ...(row.payee ? [] : ["payee"]),
    ...(row.expenseDate ? [] : ["expenseDate"]),
    ...(row.lines.length > 0 ? [] : ["lines"]),
  ];
}

/** ธงตามกฎ ณ ตอนนี้ (ไม่ดูว่ากรอกเหตุผลไว้แล้วหรือยัง) */
async function ruleFlags(tx: Tx, row: ExpenseDbRow) {
  const files = await documents.list(tx, RECORD_TYPE, row.id);
  const backdated = row.expenseDate !== null && isBackdated(toDay(row.expenseDate) as string, row.createdAt);
  const duplicates = await findDuplicates(tx, row);
  const flags: ExpenseFlag[] = [
    ...(backdated ? (["backdated"] as const) : []),
    ...(files.length === 0 ? (["no_evidence"] as const) : []),
    ...(duplicates.length > 0 ? (["duplicate"] as const) : []),
  ];
  return { flags, backdated, noFiles: files.length === 0, duplicates };
}

export async function preview(tx: Tx, by: Actor, id: string): Promise<ExpensePreview> {
  const { row } = await access(tx, by, id);
  const { flags, duplicates } = await ruleFlags(tx, row);
  return { total: toDb(totalOf(row)), missing: missingFields(row), flags, duplicates };
}

/**
 * ส่งตรวจ: ตรวจความครบ หลักฐาน เหตุผลย้อนหลัง และรายการซ้ำ แล้วให้ approval ล็อกวงเงินตามยอดรวม
 * เหตุผลที่ไม่จำเป็นแล้ว (เช่น เหตุผลไม่มีหลักฐานแต่แนบไฟล์แล้ว) จะถูกล้างทิ้ง เพื่อไม่ให้ติดธงผิด
 */
export async function submit(
  tx: Tx,
  by: Actor,
  row: ExpenseDbRow,
  state: { caseId: string; status: Status },
): Promise<{ status: Status }> {
  if (state.status !== "draft") {
    // ให้ approval ตัดสินเป็น ILLEGAL_TRANSITION
    const result = await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by });
    return { status: result.status };
  }

  const missing = missingFields(row);
  if (missing.length > 0) {
    throw new ExpenseError("INCOMPLETE", `Missing: ${missing.join(", ")}`, missing);
  }
  const { backdated, noFiles, duplicates } = await ruleFlags(tx, row);
  if (noFiles && !row.noEvidenceReason) {
    throw new ExpenseError("EVIDENCE_REQUIRED", "Attach a file or give a reason why there is no evidence");
  }
  if (backdated && !row.backdatedReason) {
    throw new ExpenseError("REASON_REQUIRED", "A reason is required for an expense dated more than 7 days back");
  }
  if (duplicates.length > 0 && !row.duplicateAckReason) {
    throw new ExpenseError("DUPLICATE_UNACKNOWLEDGED", "A possible duplicate exists; acknowledge it with a reason");
  }

  const total = toDb(totalOf(row));
  const result = await approval.act(tx, {
    caseId: state.caseId,
    action: "submit",
    actor: by,
    snapshot: { amount: total, at: new Date() },
  });

  const stale = {
    ...(!backdated && row.backdatedReason ? { backdatedReason: null } : {}),
    ...(!noFiles && row.noEvidenceReason ? { noEvidenceReason: null } : {}),
    ...(duplicates.length === 0 && row.duplicateAckReason ? { duplicateAckReason: null } : {}),
  };
  if (Object.keys(stale).length > 0) await tx.expense.update({ where: { id: row.id }, data: stale });

  await record(tx, {
    actorId: by.id,
    entityType: "expense",
    entityId: row.id,
    action: "submit",
    after: { total, flags: flagsOf({ ...row, ...stale }) },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}
