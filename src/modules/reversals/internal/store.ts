import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { ReversalError } from "./errors";

const RECORD_TYPE = "reversal";

export type ReversalRow = {
  id: string;
  sourceType: string;
  sourceId: string;
  entryId: string;
  amount: string;
  reason: string;
  makerId: string;
  docNumber: string | null;
  status: Status;
  round: number;
  createdAt: Date;
  postedAt: Date | null;
};

export type ReversalAction = "submit" | "review" | "approve" | "sendBack" | "reject" | "post";

type DbRow = {
  id: string;
  sourceType: string;
  sourceId: string;
  entryId: string;
  amount: { toFixed(digits: number): string };
  reason: string;
  makerId: string;
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

async function toRows(tx: Tx, rows: DbRow[]): Promise<ReversalRow[]> {
  const statuses = await approval.statusOfMany(tx, RECORD_TYPE, rows.map((r) => r.id));
  return rows.flatMap((row) => {
    const state = statuses.get(row.id);
    if (!state) return [];
    return [
      {
        id: row.id,
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        entryId: row.entryId,
        amount: row.amount.toFixed(2),
        reason: row.reason,
        makerId: row.makerId,
        docNumber: row.docNumber,
        status: state.status,
        round: state.round,
        createdAt: row.createdAt,
        postedAt: row.postedAt,
      },
    ];
  });
}

/** กันคำขอซ้อนของรายการเดียวกัน: ล็อกตามต้นทางจนจบธุรกรรม */
async function lockSource(tx: Tx, sourceType: string, sourceId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reversal:${sourceType}:${sourceId}`}, 0))`;
}

export async function request(
  tx: Tx,
  by: Actor,
  r: { sourceType: string; sourceId: string; entryId: string; amount: string; reason: string },
): Promise<{ id: string }> {
  if (!can(by, "record.create")) {
    throw new ReversalError("FORBIDDEN", "Only a maker may request a reversal");
  }
  const reason = r.reason.trim();
  if (reason.length === 0) throw new ReversalError("REASON_REQUIRED", "A reason is required to request a reversal");

  let amount: string;
  try {
    amount = toDb(parseMoney(r.amount));
  } catch (error) {
    if (error instanceof MoneyError) throw new ReversalError("INVALID", "Invalid reversal amount");
    throw error;
  }
  if (parseMoney(amount).lte(0)) throw new ReversalError("INVALID", "Reversal amount must be greater than zero");

  const entry = await tx.journalEntry.findUnique({ where: { id: r.entryId }, select: { id: true } });
  if (!entry) throw new ReversalError("NOT_FOUND", `Journal entry ${r.entryId} not found`);

  await lockSource(tx, r.sourceType, r.sourceId);

  const existing = await tx.reversal.findMany({ where: { sourceType: r.sourceType, sourceId: r.sourceId } });
  if (existing.some((row) => row.postedAt !== null)) {
    throw new ReversalError("ALREADY_REVERSED", "This record is already reversed");
  }
  const states = await approval.statusOfMany(tx, RECORD_TYPE, existing.map((row) => row.id));
  const open = [...states.values()].some((s) => s.status !== "rejected" && s.status !== "cancelled");
  if (open) throw new ReversalError("ALREADY_REQUESTED", "A reversal request for this record is already open");

  const id = randomUUID();
  await tx.reversal.create({
    data: {
      id,
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      entryId: r.entryId,
      amount,
      reason,
      makerId: by.id,
    },
  });
  const { caseId } = await approval.open(tx, {
    recordType: RECORD_TYPE,
    recordId: id,
    path: "B",
    amount,
    makerId: by.id,
  });
  await approval.act(tx, { caseId, action: "submit", actor: by, snapshot: { amount, at: new Date() } });
  await record(tx, {
    actorId: by.id,
    entityType: "reversal",
    entityId: id,
    action: "request",
    after: { sourceType: r.sourceType, sourceId: r.sourceId, entryId: r.entryId, amount },
    reason,
    approvalCaseId: caseId,
  });
  return { id };
}

export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: ReversalAction,
  i: { reason?: string } = {},
): Promise<{ status: Status }> {
  const row = await tx.reversal.findUnique({ where: { id } });
  if (!row) throw new ReversalError("NOT_FOUND", `Reversal ${id} not found`);
  const state = (await approval.statusOfMany(tx, RECORD_TYPE, [id])).get(id);
  if (!state) throw new ReversalError("NOT_FOUND", `Reversal ${id} has no approval case`);

  const newReason = action === "submit" && i.reason !== undefined ? i.reason.trim() : null;
  if (newReason !== null && newReason.length === 0) {
    throw new ReversalError("REASON_REQUIRED", "A reason is required to request a reversal");
  }

  const result = await approval.act(tx, {
    caseId: state.caseId,
    action,
    actor,
    reason: action === "submit" ? undefined : i.reason,
    ...(action === "submit" ? { snapshot: { amount: row.amount.toFixed(2), at: new Date() } } : {}),
  });

  if (newReason !== null && newReason !== row.reason) {
    await tx.reversal.update({ where: { id }, data: { reason: newReason } });
    await record(tx, {
      actorId: actor.id,
      entityType: "reversal",
      entityId: id,
      action: "update",
      before: { reason: row.reason },
      after: { reason: newReason },
      approvalCaseId: state.caseId,
    });
  }

  if (action === "post") {
    const at = new Date();
    const issued = await numbering.next(tx, "REV", at);
    const reversed = await ledger.reverseEntry(tx, {
      entryId: row.entryId,
      occurredOn: bangkokDate(at),
      reason: row.reason,
      actorId: actor.id,
    });
    // กลับรายการเงินเข้า (เช่น ยอดยกมา) ต้องไม่ทำให้วัตถุประสงค์ใดติดลบ
    const purposeLines = await tx.journalLine.findMany({
      where: { entryId: row.entryId, purposeId: { not: null } },
      select: { purposeId: true },
      distinct: ["purposeId"],
    });
    for (const line of purposeLines) {
      if ((await ledger.balanceOf(tx, { purposeId: line.purposeId as string })).isNegative()) {
        throw new ReversalError("PURPOSE_NEGATIVE", "Reversing this record would make a purpose balance negative");
      }
    }
    await tx.reversal.update({
      where: { id },
      data: { docNumber: issued.number, reversalEntryId: reversed.entryId, postedAt: at },
    });
    await record(tx, {
      actorId: actor.id,
      entityType: "reversal",
      entityId: id,
      action: "post",
      after: { docNumber: issued.number, reversalEntryId: reversed.entryId },
      approvalCaseId: state.caseId,
    });
  }

  return { status: result.status };
}

export async function get(tx: Tx, id: string): Promise<ReversalRow | null> {
  const row = await tx.reversal.findUnique({ where: { id } });
  if (!row) return null;
  return (await toRows(tx, [row]))[0] ?? null;
}

export async function list(
  tx: Tx,
  f: { sourceType?: string; sourceId?: string; status?: Status[] } = {},
): Promise<ReversalRow[]> {
  const rows = await tx.reversal.findMany({
    where: { sourceType: f.sourceType, sourceId: f.sourceId },
    orderBy: { createdAt: "asc" },
  });
  const all = await toRows(tx, rows);
  return f.status ? all.filter((r) => f.status?.includes(r.status)) : all;
}

export async function isReversed(tx: Tx, sourceType: string, sourceId: string): Promise<boolean> {
  const count = await tx.reversal.count({ where: { sourceType, sourceId, postedAt: { not: null } } });
  return count > 0;
}
