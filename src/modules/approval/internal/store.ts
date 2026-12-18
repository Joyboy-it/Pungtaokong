import type { Tx } from "@/lib/db";
import { parseMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { decide } from "./decide";
import type { Action, Path, Requirement, Status } from "./decide";
import { ApprovalError } from "./errors";

export type OpenInput = {
  recordType: string;
  recordId: string;
  path: Path;
  amount: string;
  makerId: string;
};

export type ApprovalCaseRow = {
  id: string;
  recordType: string;
  recordId: string;
  path: Path;
  status: Status;
  round: number;
  makerId: string;
  amount: string;
  createdAt: Date;
};

export async function open(tx: Tx, o: OpenInput): Promise<{ caseId: string }> {
  const amount = toDb(parseMoney(o.amount));

  const existing = await tx.approvalCase.findUnique({
    where: { recordType_recordId: { recordType: o.recordType, recordId: o.recordId } },
    select: { id: true },
  });
  if (existing) {
    throw new ApprovalError("ALREADY_OPEN", `${o.recordType} ${o.recordId} already has an approval case`);
  }

  const created = await tx.approvalCase.create({
    data: {
      recordType: o.recordType,
      recordId: o.recordId,
      path: o.path,
      status: "draft",
      round: 1,
      makerId: o.makerId,
      amount,
    },
    select: { id: true },
  });

  await record(tx, {
    actorId: o.makerId,
    entityType: "approval_case",
    entityId: created.id,
    action: "open",
    after: { recordType: o.recordType, recordId: o.recordId, path: o.path, amount },
  });

  return { caseId: created.id };
}

export async function act(
  tx: Tx,
  a: {
    caseId: string;
    action: Action;
    actor: Actor;
    reason?: string;
    /** ใช้เฉพาะ submit บนเส้นทาง B: ยอดและเวลาที่ใช้เลือกวงเงิน (ไม่ส่ง = ใช้ยอดของเคสและเวลาปัจจุบัน) */
    snapshot?: { amount: string; at: Date };
  },
): Promise<{ status: Status; round: number }> {
  // ล็อกแถวของเคสจนจบธุรกรรม เพื่อไม่ให้สองคำสั่งพร้อมกันผ่านการตรวจเดียวกัน (เช่น อนุมัติซ้ำ)
  await tx.$queryRaw`SELECT id FROM approval_cases WHERE id = ${a.caseId}::uuid FOR UPDATE`;

  const current = await tx.approvalCase.findUnique({ where: { id: a.caseId } });
  if (!current) {
    throw new ApprovalError("CASE_NOT_FOUND", `Approval case ${a.caseId} not found`);
  }

  const roundSteps = await tx.approvalStep.findMany({
    where: { caseId: current.id, round: current.round },
    select: { action: true, actorId: true },
  });

  const result = decide({
    path: current.path as Path,
    status: current.status as Status,
    action: a.action,
    actor: a.actor,
    makerId: current.makerId,
    roundSteps: roundSteps.map((s) => ({ action: s.action as Action, actorId: s.actorId })),
    requirement: (current.requirement as Requirement | null) ?? null,
    reason: a.reason,
  });
  if (!result.ok) {
    throw new ApprovalError(result.code, `Action ${a.action} is not allowed: ${result.code}`);
  }

  const nextRound = a.action === "sendBack" ? current.round + 1 : current.round;

  // ยอดตอนส่งตรวจอัปเดตได้ ไม่บันทึกเงื่อนไขวงเงินอีกต่อไป
  const submittedAmount =
    a.action === "submit" && a.snapshot ? toDb(parseMoney(a.snapshot.amount)) : null;

  await tx.approvalStep.create({
    data: {
      caseId: current.id,
      round: current.round,
      action: a.action,
      actorId: a.actor.id,
      reason: a.reason,
    },
  });
  await tx.approvalCase.update({
    where: { id: current.id },
    data: {
      status: result.next,
      round: nextRound,
      ...(submittedAmount !== null ? { amount: submittedAmount } : {}),
    },
  });
  await record(tx, {
    actorId: a.actor.id,
    entityType: "approval_case",
    entityId: current.id,
    action: a.action,
    before: { status: current.status, round: current.round },
    after: { status: result.next, round: nextRound },
    reason: a.reason,
  });

  return { status: result.next, round: nextRound };
}

/** บันทึกตรงจากสถานะร่างเป็น posted บนเส้นทาง A (ไม่ผ่านขั้นส่งตรวจ) สำหรับรายการที่อนุญาตให้ผู้บันทึกออกเอกสารได้ทันที */
export async function postDirect(
  tx: Tx,
  a: { caseId: string; actor: Actor; amount?: string },
): Promise<{ status: "posted"; round: number }> {
  await tx.$queryRaw`SELECT id FROM approval_cases WHERE id = ${a.caseId}::uuid FOR UPDATE`;

  const current = await tx.approvalCase.findUnique({ where: { id: a.caseId } });
  if (!current) {
    throw new ApprovalError("CASE_NOT_FOUND", `Approval case ${a.caseId} not found`);
  }
  if (current.status !== "draft" || current.path !== "A") {
    throw new ApprovalError("ILLEGAL_TRANSITION", `Direct post is only allowed on draft Path A cases`);
  }
  if (!can(a.actor, "record.create") || a.actor.id !== current.makerId) {
    throw new ApprovalError("NOT_PERMITTED", `Only the maker may direct-post this record`);
  }

  const nextAmount = a.amount !== undefined ? toDb(parseMoney(a.amount)) : null;

  await tx.approvalStep.create({
    data: {
      caseId: current.id,
      round: current.round,
      action: "post",
      actorId: a.actor.id,
    },
  });
  await tx.approvalCase.update({
    where: { id: current.id },
    data: {
      status: "posted",
      ...(nextAmount !== null ? { amount: nextAmount } : {}),
    },
  });
  await record(tx, {
    actorId: a.actor.id,
    entityType: "approval_case",
    entityId: current.id,
    action: "post",
    before: { status: current.status, round: current.round },
    after: { status: "posted", round: current.round },
  });

  return { status: "posted", round: current.round };
}

export async function statusOf(
  tx: Tx,
  recordType: string,
  recordId: string,
): Promise<{ caseId: string; status: Status; round: number; path: Path } | null> {
  const row = await tx.approvalCase.findUnique({
    where: { recordType_recordId: { recordType, recordId } },
  });
  if (!row) return null;
  return { caseId: row.id, status: row.status as Status, round: row.round, path: row.path as Path };
}

export type CaseSummary = { caseId: string; status: Status; round: number; path: Path; makerId: string };

/** สถานะของหลายรายการในคำสั่งเดียว (คืนเฉพาะรายการที่มีเคส) */
export async function statusOfMany(
  tx: Tx,
  recordType: string,
  ids: string[],
): Promise<Map<string, CaseSummary>> {
  if (ids.length === 0) return new Map();
  const rows = await tx.approvalCase.findMany({ where: { recordType, recordId: { in: ids } } });
  return new Map(
    rows.map((row) => [
      row.recordId,
      { caseId: row.id, status: row.status as Status, round: row.round, path: row.path as Path, makerId: row.makerId },
    ]),
  );
}

export type HistoryRow = { round: number; action: Action; actorId: string; reason: string | null; at: Date };

/** ขั้นตอนที่เกิดขึ้นจริงทั้งหมดของรายการ เรียงตามเวลา */
export async function historyOf(tx: Tx, recordType: string, recordId: string): Promise<HistoryRow[]> {
  const found = await tx.approvalCase.findUnique({
    where: { recordType_recordId: { recordType, recordId } },
    select: { id: true },
  });
  if (!found) return [];
  const steps = await tx.approvalStep.findMany({ where: { caseId: found.id }, orderBy: { at: "asc" } });
  return steps.map((s) => ({
    round: s.round,
    action: s.action as Action,
    actorId: s.actorId,
    reason: s.reason,
    at: s.at,
  }));
}

export async function listByStatus(
  tx: Tx,
  status: Status | Status[],
  f: { recordType?: string } = {},
): Promise<ApprovalCaseRow[]> {
  const rows = await tx.approvalCase.findMany({
    where: { status: Array.isArray(status) ? { in: status } : status, recordType: f.recordType },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    recordType: row.recordType,
    recordId: row.recordId,
    path: row.path as Path,
    status: row.status as Status,
    round: row.round,
    makerId: row.makerId,
    amount: row.amount.toFixed(2),
    createdAt: row.createdAt,
  }));
}