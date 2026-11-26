import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, sumMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { reversals } from "@/modules/reversals";
import { TreasuryError } from "./errors";

const RECORD_TYPE = "opening_balance";

export type OpeningLineInput = { purposeId: string | null; amount: string };

export type OpeningBalanceDetail = {
  id: string;
  financialAccountId: string;
  asOf: string | null;
  lines: { purposeId: string | null; amount: string }[];
  makerId: string;
  docNumber: string | null;
  status: Status;
  round: number;
  postedAt: Date | null;
  journalEntryId: string | null;
};

export type OpeningAction = "submit" | "review" | "approve" | "sendBack" | "reject" | "cancel" | "post";

const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

async function lockAccount(tx: Tx, financialAccountId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`opening:${financialAccountId}`}, 0))`;
}

type OpeningRow = NonNullable<Awaited<ReturnType<typeof loadRow>>>;

async function loadRow(tx: Tx, id: string) {
  return tx.openingBalance.findUnique({
    where: { id },
    include: { lines: { orderBy: { id: "asc" } } },
  });
}

function total(row: OpeningRow): Decimal {
  return sumMoney(row.lines.map((l) => new Decimal(l.amount.toString())));
}

async function toDetails(tx: Tx, rows: OpeningRow[]): Promise<OpeningBalanceDetail[]> {
  const states = await approval.statusOfMany(tx, RECORD_TYPE, rows.map((r) => r.id));
  return rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state) return [];
    return [
      {
        id: row.id,
        financialAccountId: row.financialAccountId,
        asOf: toDay(row.asOf),
        lines: row.lines.map((l) => ({ purposeId: l.purposeId, amount: l.amount.toFixed(2) })),
        makerId: row.makerId,
        docNumber: row.docNumber,
        status: state.status,
        round: state.round,
        postedAt: row.postedAt,
        journalEntryId: row.journalEntryId,
      },
    ];
  });
}

/** ยอดยกมาที่ยังใช้งานอยู่ของบัญชี: ไม่ใช่ที่ไม่อนุมัติ/ยกเลิก และไม่ใช่ที่ถูกกลับรายการแล้ว */
async function activeOpenings(tx: Tx, financialAccountId: string): Promise<OpeningBalanceDetail[]> {
  const rows = await tx.openingBalance.findMany({
    where: { financialAccountId },
    include: { lines: { orderBy: { id: "asc" } } },
  });
  const details = await toDetails(tx, rows);
  const reversed = new Set(
    (await reversals.list(tx, { sourceType: RECORD_TYPE, status: ["posted"] })).map((r) => r.sourceId),
  );
  return details.filter((d) => {
    if (d.status === "rejected" || d.status === "cancelled") return false;
    if (d.status === "posted" && reversed.has(d.id)) return false;
    return true;
  });
}

/** วันที่ของยอดยกมาที่ Post แล้วและยังไม่ถูกกลับรายการ (null ถ้าไม่มี) */
export async function activeOpeningAsOf(tx: Tx, financialAccountId: string): Promise<string | null> {
  const posted = (await activeOpenings(tx, financialAccountId)).find((d) => d.status === "posted");
  return posted?.asOf ?? null;
}

export async function createDraft(tx: Tx, by: Actor, i: { financialAccountId: string }): Promise<{ id: string }> {
  if (!can(by, "record.create")) {
    throw new TreasuryError("FORBIDDEN", "Only a maker may create an opening balance");
  }
  const account = await tx.financialAccount.findUnique({ where: { id: i.financialAccountId } });
  if (!account) throw new TreasuryError("NOT_FOUND", `Financial account ${i.financialAccountId} not found`);
  if (!account.active) throw new TreasuryError("INACTIVE", "This financial account is inactive");

  await lockAccount(tx, account.id);
  if ((await activeOpenings(tx, account.id)).length > 0) {
    throw new TreasuryError("OPENING_EXISTS", "This financial account already has an active opening balance");
  }

  const created = await tx.openingBalance.create({
    data: { financialAccountId: account.id, makerId: by.id },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: RECORD_TYPE,
    recordId: created.id,
    path: "B",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: "opening_balance",
    entityId: created.id,
    action: "create",
    after: { financialAccountId: account.id },
    approvalCaseId: caseId,
  });
  return created;
}

function validAsOf(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || toDay(parsed) !== value) {
    throw new TreasuryError("INVALID", "The as-of date is not a valid date");
  }
  if (value > bangkokDate(new Date())) {
    throw new TreasuryError("INVALID", "The as-of date cannot be in the future");
  }
  return value;
}

async function validLines(tx: Tx, lines: OpeningLineInput[]): Promise<{ purposeId: string | null; amount: string }[]> {
  const seen = new Set<string>();
  const parsed = lines.map((line) => {
    let amount: Decimal;
    try {
      amount = parseMoney(line.amount);
    } catch (error) {
      if (error instanceof MoneyError) throw new TreasuryError("INVALID", "Invalid amount on an opening balance line");
      throw error;
    }
    if (amount.lte(0)) throw new TreasuryError("INVALID", "Each line must be greater than zero");
    const key = line.purposeId ?? "general";
    if (seen.has(key)) throw new TreasuryError("INVALID", "Each purpose may appear only once");
    seen.add(key);
    return { purposeId: line.purposeId, amount: toDb(amount) };
  });

  const purposeIds = parsed.flatMap((l) => (l.purposeId ? [l.purposeId] : []));
  if (purposeIds.length > 0) {
    const found = await tx.purpose.findMany({ where: { id: { in: purposeIds } }, select: { id: true, active: true } });
    const ok = new Set(found.filter((p) => p.active).map((p) => p.id));
    if (purposeIds.some((id) => !ok.has(id))) {
      throw new TreasuryError("INVALID", "A line uses a purpose that does not exist or is inactive");
    }
  }
  return parsed;
}

export async function saveDraft(
  tx: Tx,
  by: Actor,
  id: string,
  p: { asOf?: string; lines?: OpeningLineInput[] },
): Promise<void> {
  const row = await loadRow(tx, id);
  if (!row) throw new TreasuryError("NOT_FOUND", `Opening balance ${id} not found`);
  if (row.makerId !== by.id) throw new TreasuryError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, RECORD_TYPE, [id])).get(id);
  if (state?.status !== "draft") throw new TreasuryError("NOT_DRAFT", "Only a draft can be edited");

  const asOf = p.asOf === undefined ? undefined : validAsOf(p.asOf);
  const lines = p.lines === undefined ? undefined : await validLines(tx, p.lines);

  if (asOf !== undefined) {
    await tx.openingBalance.update({ where: { id }, data: { asOf: new Date(`${asOf}T00:00:00.000Z`) } });
  }
  if (lines !== undefined) {
    await tx.openingBalanceLine.deleteMany({ where: { openingBalanceId: id } });
    await tx.openingBalanceLine.createMany({
      data: lines.map((l) => ({ openingBalanceId: id, purposeId: l.purposeId, amount: l.amount })),
    });
  }
  await record(tx, {
    actorId: by.id,
    entityType: "opening_balance",
    entityId: id,
    action: "update",
    before: { asOf: toDay(row.asOf), lines: row.lines.map((l) => ({ purposeId: l.purposeId, amount: l.amount.toFixed(2) })) },
    after: { ...(asOf !== undefined ? { asOf } : {}), ...(lines !== undefined ? { lines } : {}) },
  });
}

export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: OpeningAction,
  i: { reason?: string } = {},
): Promise<{ status: Status }> {
  const row = await loadRow(tx, id);
  if (!row) throw new TreasuryError("NOT_FOUND", `Opening balance ${id} not found`);
  const state = (await approval.statusOfMany(tx, RECORD_TYPE, [id])).get(id);
  if (!state) throw new TreasuryError("NOT_FOUND", `Opening balance ${id} has no approval case`);

  if (action === "submit") {
    if (!row.asOf) throw new TreasuryError("INVALID", "An as-of date is required before submitting");
    if (row.lines.length === 0) throw new TreasuryError("INVALID", "At least one line is required before submitting");
    const result = await approval.act(tx, {
      caseId: state.caseId,
      action,
      actor,
      snapshot: { amount: toDb(total(row)), at: new Date() },
    });
    return { status: result.status };
  }

  if (action !== "post") {
    const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
    return { status: result.status };
  }

  // Post: ตรวจก่อนว่าบัญชีเงินและวัตถุประสงค์ยังใช้งานอยู่ แล้วให้ approval ตัดสินสิทธิ์
  const account = await tx.financialAccount.findUniqueOrThrow({ where: { id: row.financialAccountId } });
  const purposeIds = row.lines.flatMap((l) => (l.purposeId ? [l.purposeId] : []));
  const purposes = await tx.purpose.findMany({ where: { id: { in: purposeIds } }, select: { active: true } });
  if (!account.active || purposes.some((p) => !p.active)) {
    throw new TreasuryError("INACTIVE", "The financial account or a purpose on this record is inactive");
  }
  const result = await approval.act(tx, { caseId: state.caseId, action, actor });

  const at = new Date();
  const issued = await numbering.next(tx, "OPN", at);
  const accountKey = account.type === "bank" ? "BANK" : "CASH";
  const sum = toDb(total(row));
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: RECORD_TYPE,
      sourceId: id,
      occurredOn: toDay(row.asOf) as string,
      memo: `ยอดยกมา ${issued.number}`,
      lines: [
        ...row.lines.map((l) => ({
          accountKey,
          debit: l.amount.toFixed(2),
          financialAccountId: row.financialAccountId,
          ...(l.purposeId ? { purposeId: l.purposeId } : {}),
        })),
        { accountKey: "OPENING_BALANCE_EQUITY", credit: sum },
      ],
    },
    actor.id,
  );
  await tx.openingBalance.update({
    where: { id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: "opening_balance",
    entityId: id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, total: sum },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<OpeningBalanceDetail | null> {
  const row = await loadRow(tx, id);
  if (!row) return null;
  const detail = (await toDetails(tx, [row]))[0];
  if (!detail || !canView(actor, detail)) return null;
  return detail;
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { financialAccountId?: string; status?: Status[] } = {},
): Promise<OpeningBalanceDetail[]> {
  const rows = await tx.openingBalance.findMany({
    where: { financialAccountId: f.financialAccountId },
    include: { lines: { orderBy: { id: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
  const details = await toDetails(tx, rows);
  return details.filter((d) => canView(actor, d) && (!f.status || f.status.includes(d.status)));
}

export async function requestReversal(
  tx: Tx,
  by: Actor,
  id: string,
  reason: string,
): Promise<{ reversalId: string }> {
  const detail = await get(tx, by, id);
  if (!detail) throw new TreasuryError("NOT_FOUND", `Opening balance ${id} not found`);
  if (detail.status !== "posted" || !detail.journalEntryId) {
    throw new TreasuryError("INVALID", "Only a posted opening balance can be reversed");
  }
  const amount = toDb(sumMoney(detail.lines.map((l) => new Decimal(l.amount))));
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: RECORD_TYPE,
    sourceId: id,
    entryId: detail.journalEntryId,
    amount,
    reason,
  });
  return { reversalId };
}
