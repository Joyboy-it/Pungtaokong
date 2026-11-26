import type { Tx } from "@/lib/db";
import { parseMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { settings } from "@/modules/settings";
import { decide } from "./decide";
import type { Action, Path, Requirement, Status } from "./decide";
import { ApprovalError } from "./errors";

export type OpenInput = {
  recordType: string;
  recordId: string;
  path: Path;
  amount: string;
  makerId: string;
  /** เวลาที่ใช้เลือกเวอร์ชันวงเงินอนุมัติ (เส้นทาง B) */
  at: Date;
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

  // เส้นทาง B บันทึกเงื่อนไขอนุมัติ ณ ตอนเปิดรายการ เพื่อไม่ให้การแก้วงเงินภายหลังเปลี่ยนผลของรายการนี้
  const requirement = o.path === "B" ? await settings.requirementFor(tx, amount, o.at) : null;

  const created = await tx.approvalCase.create({
    data: {
      recordType: o.recordType,
      recordId: o.recordId,
      path: o.path,
      status: "draft",
      round: 1,
      makerId: o.makerId,
      amount,
      requirement: requirement ?? undefined,
    },
    select: { id: true },
  });

  await record(tx, {
    actorId: o.makerId,
    entityType: "approval_case",
    entityId: created.id,
    action: "open",
    after: { recordType: o.recordType, recordId: o.recordId, path: o.path, amount, requirement },
  });

  return { caseId: created.id };
}

export async function act(
  tx: Tx,
  a: { caseId: string; action: Action; actor: Actor; reason?: string },
): Promise<{ status: Status; round: number }> {
  const current = await tx.approvalCase.findUnique({ where: { id: a.caseId } });
  if (!current) {
    throw new ApprovalError("CASE_NOT_FOUND", `Approval case ${a.caseId} not found`);
  }

  // ร่างเป็นของ maker ที่เปิดรายการ คนอื่นส่งแทนไม่ได้
  if (a.action === "submit" && a.actor.id !== current.makerId) {
    throw new ApprovalError("NOT_PERMITTED", "Only the maker of the record may submit it");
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
    data: { status: result.next, round: nextRound },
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

export async function listByStatus(
  tx: Tx,
  status: "pending_review" | "pending_approval",
): Promise<ApprovalCaseRow[]> {
  const rows = await tx.approvalCase.findMany({ where: { status }, orderBy: { createdAt: "asc" } });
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