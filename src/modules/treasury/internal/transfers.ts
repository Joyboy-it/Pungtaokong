import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { documents } from "@/modules/documents";
import type { DocumentRow } from "@/modules/documents";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { reversals } from "@/modules/reversals";
import { getFinancialAccount } from "./accounts";
import { TreasuryError } from "./errors";

export const TRANSFER = "transfer";

const MAX_FILES = 10;
const NOTE_MAX = 500;

export type TransferDetail = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: string | null;
  transferredOn: string | null;
  note: string | null;
  makerId: string;
  docNumber: string | null;
  status: Status;
  round: number;
  createdAt: Date;
  postedAt: Date | null;
  journalEntryId: string | null;
};

export type TransferAction = "submit" | "review" | "sendBack" | "reject" | "cancel";

export type TransferDraftPatch = {
  fromAccountId?: string;
  toAccountId?: string;
  amount?: string;
  transferredOn?: string;
  note?: string | null;
};

const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

async function lockFromAccount(tx: Tx, fromAccountId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`transfer:${fromAccountId}`}, 0))`;
}

type TransferRow = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: { toFixed(digits: number): string; toString(): string } | null;
  transferredOn: Date | null;
  note: string | null;
  makerId: string;
  docNumber: string | null;
  journalEntryId: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

async function loadRow(tx: Tx, id: string): Promise<TransferRow | null> {
  return tx.transfer.findUnique({ where: { id } });
}

async function toDetails(tx: Tx, rows: TransferRow[]): Promise<TransferDetail[]> {
  if (rows.length === 0) return [];
  const states = await approval.statusOfMany(
    tx,
    TRANSFER,
    rows.map((r) => r.id),
  );
  return rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state) return [];
    return [
      {
        id: row.id,
        fromAccountId: row.fromAccountId,
        toAccountId: row.toAccountId,
        amount: row.amount ? row.amount.toFixed(2) : null,
        transferredOn: toDay(row.transferredOn),
        note: row.note,
        makerId: row.makerId,
        docNumber: row.docNumber,
        status: state.status,
        round: state.round,
        createdAt: row.createdAt,
        postedAt: row.postedAt,
        journalEntryId: row.journalEntryId,
      },
    ];
  });
}

function validDay(value: string): string {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || toDay(parsed) !== value) {
    throw new TreasuryError("INVALID", "The transfer date is not a valid date");
  }
  if (value > bangkokDate(new Date())) {
    throw new TreasuryError("INVALID", "The transfer date cannot be in the future");
  }
  return value;
}

function validAmount(value: string): string {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new TreasuryError("INVALID", "Invalid transfer amount");
    throw error;
  }
  if (amount.lte(0)) throw new TreasuryError("INVALID", "Transfer amount must be greater than zero");
  return toDb(amount);
}

function cleanNote(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length > NOTE_MAX) {
    throw new TreasuryError("INVALID", `Note must be at most ${NOTE_MAX} characters`);
  }
  return trimmed.length > 0 ? trimmed : null;
}

async function checkPairActive(tx: Tx, fromAccountId: string, toAccountId: string) {
  if (fromAccountId === toAccountId) {
    throw new TreasuryError("SAME_ACCOUNT", "Source and destination accounts must be different");
  }
  const [fromAccount, toAccount] = await Promise.all([
    getFinancialAccount(tx, fromAccountId),
    getFinancialAccount(tx, toAccountId),
  ]);
  if (!fromAccount) throw new TreasuryError("NOT_FOUND", `Financial account ${fromAccountId} not found`);
  if (!toAccount) throw new TreasuryError("NOT_FOUND", `Financial account ${toAccountId} not found`);
  if (!fromAccount.active || !toAccount.active) {
    throw new TreasuryError("INACTIVE", "Both financial accounts must be active");
  }
  return { fromAccount, toAccount };
}

/** ตรวจความพร้อมก่อนส่งตรวจและก่อน Post: บัญชีเปิดใช้ + ไม่ซ้ำ + วันไม่ก่อนยอดยกมา + ยอดต้นทางพอโอน */
async function validateReady(tx: Tx, row: TransferRow) {
  if (!row.amount) throw new TreasuryError("INVALID", "Transfer amount is required");
  if (!row.transferredOn) throw new TreasuryError("INVALID", "Transfer date is required");
  const amount = new Decimal(row.amount.toString());
  if (amount.lte(0)) throw new TreasuryError("INVALID", "Transfer amount must be greater than zero");
  const transferredOn = validDay(toDay(row.transferredOn) as string);

  const { fromAccount, toAccount } = await checkPairActive(tx, row.fromAccountId, row.toAccountId);
  if (!fromAccount.openingAsOf || transferredOn < fromAccount.openingAsOf) {
    throw new TreasuryError("BEFORE_OPENING", "Transfer date is before source account opening balance");
  }
  if (!toAccount.openingAsOf || transferredOn < toAccount.openingAsOf) {
    throw new TreasuryError("BEFORE_OPENING", "Transfer date is before destination account opening balance");
  }

  const balance = await ledger.balanceOf(tx, {
    accountKey: fromAccount.ledgerKey,
    financialAccountId: fromAccount.id,
  });
  if (balance.lt(amount)) {
    throw new TreasuryError("INSUFFICIENT_BALANCE", "Source account does not have sufficient balance");
  }

  return { amount, value: toDb(amount), transferredOn, fromAccount, toAccount };
}

export async function createDraft(
  tx: Tx,
  by: Actor,
  i: { fromAccountId: string; toAccountId: string },
): Promise<{ id: string }> {
  if (!can(by, "record.create")) {
    throw new TreasuryError("FORBIDDEN", "Only a maker may create a transfer");
  }
  await checkPairActive(tx, i.fromAccountId, i.toAccountId);

  const created = await tx.transfer.create({
    data: {
      fromAccountId: i.fromAccountId,
      toAccountId: i.toAccountId,
      makerId: by.id,
    },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: TRANSFER,
    recordId: created.id,
    path: "A",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: TRANSFER,
    entityId: created.id,
    action: "create",
    after: { fromAccountId: i.fromAccountId, toAccountId: i.toAccountId },
    approvalCaseId: caseId,
  });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: TransferDraftPatch): Promise<void> {
  if (!can(by, "record.create")) {
    throw new TreasuryError("FORBIDDEN", "Only a maker may edit a transfer");
  }
  const row = await loadRow(tx, id);
  if (!row) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  if (row.makerId !== by.id) throw new TreasuryError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, TRANSFER, [id])).get(id);
  if (state?.status !== "draft") throw new TreasuryError("NOT_DRAFT", "Only a draft can be edited");

  const nextFrom = p.fromAccountId ?? row.fromAccountId;
  const nextTo = p.toAccountId ?? row.toAccountId;
  if (p.fromAccountId !== undefined || p.toAccountId !== undefined) {
    await checkPairActive(tx, nextFrom, nextTo);
  }
  const amount = p.amount === undefined ? undefined : validAmount(p.amount);
  const transferredOn = p.transferredOn === undefined ? undefined : validDay(p.transferredOn);
  const note = p.note === undefined ? undefined : cleanNote(p.note);

  const data: {
    fromAccountId?: string;
    toAccountId?: string;
    amount?: string;
    transferredOn?: Date;
    note?: string | null;
  } = {};
  if (p.fromAccountId !== undefined) data.fromAccountId = nextFrom;
  if (p.toAccountId !== undefined) data.toAccountId = nextTo;
  if (amount !== undefined) data.amount = amount;
  if (transferredOn !== undefined) data.transferredOn = new Date(`${transferredOn}T00:00:00.000Z`);
  if (note !== undefined) data.note = note;

  if (Object.keys(data).length > 0) {
    await tx.transfer.update({ where: { id }, data });
  }
  await record(tx, {
    actorId: by.id,
    entityType: TRANSFER,
    entityId: id,
    action: "update",
    before: {
      fromAccountId: row.fromAccountId,
      toAccountId: row.toAccountId,
      amount: row.amount ? row.amount.toFixed(2) : null,
      transferredOn: toDay(row.transferredOn),
      note: row.note,
    },
    after: {
      ...(p.fromAccountId !== undefined ? { fromAccountId: nextFrom } : {}),
      ...(p.toAccountId !== undefined ? { toAccountId: nextTo } : {}),
      ...(amount !== undefined ? { amount } : {}),
      ...(transferredOn !== undefined ? { transferredOn } : {}),
      ...(note !== undefined ? { note } : {}),
    },
  });
}

async function requireDraftOwner(tx: Tx, by: Actor, id: string): Promise<TransferRow> {
  if (!can(by, "record.create")) throw new TreasuryError("FORBIDDEN", "Only a maker may change attachments");
  const row = await loadRow(tx, id);
  if (!row) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  if (row.makerId !== by.id) throw new TreasuryError("FORBIDDEN", "Only the owner may change attachments");
  const state = (await approval.statusOfMany(tx, TRANSFER, [id])).get(id);
  if (state?.status !== "draft") throw new TreasuryError("NOT_DRAFT", "Attachments can only be changed on a draft");
  return row;
}

export async function attachProof(
  tx: Tx,
  by: Actor,
  id: string,
  file: { name: string; bytes: Uint8Array },
): Promise<{ documentId: string }> {
  await requireDraftOwner(tx, by, id);
  const existing = await documents.list(tx, TRANSFER, id);
  if (existing.length >= MAX_FILES) {
    throw new TreasuryError("FILE_LIMIT", `At most ${MAX_FILES} files may be attached`);
  }
  const { id: documentId } = await documents.attach(tx, by, {
    ownerType: TRANSFER,
    ownerId: id,
    kind: "payment_proof",
    file,
  });
  return { documentId };
}

export async function removeProof(tx: Tx, by: Actor, id: string, docId: string, reason: string): Promise<void> {
  await requireDraftOwner(tx, by, id);
  const existing = await documents.list(tx, TRANSFER, id);
  if (!existing.some((doc) => doc.id === docId)) {
    throw new TreasuryError("NOT_FOUND", `Document ${docId} not found on transfer ${id}`);
  }
  await documents.remove(tx, by, docId, reason);
}

export async function listProofs(tx: Tx, by: Actor, id: string, includeRemoved = false): Promise<DocumentRow[]> {
  const detail = await get(tx, by, id);
  if (!detail) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  return documents.list(tx, TRANSFER, id, { includeRemoved });
}

export async function openProof(
  tx: Tx,
  by: Actor,
  id: string,
  docId: string,
): Promise<{ bytes: Uint8Array; mime: string; fileName: string }> {
  const detail = await get(tx, by, id);
  if (!detail) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  const docs = await documents.list(tx, TRANSFER, id, { includeRemoved: true });
  if (!docs.some((doc) => doc.id === docId)) {
    throw new TreasuryError("NOT_FOUND", `Document ${docId} not found on transfer ${id}`);
  }
  return documents.open(tx, by, docId);
}

export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: TransferAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  const row = await loadRow(tx, id);
  if (!row) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  const state = (await approval.statusOfMany(tx, TRANSFER, [id])).get(id);
  if (!state) throw new TreasuryError("NOT_FOUND", `Transfer ${id} has no approval case`);

  if (action === "submit") {
    if (row.makerId !== actor.id) {
      throw new TreasuryError("FORBIDDEN", "Only the owner may submit this transfer");
    }
    if (state.status !== "draft") {
      const result = await approval.act(tx, { caseId: state.caseId, action, actor });
      return { status: result.status };
    }
    const checked = await validateReady(tx, row);
    const result = await approval.act(tx, {
      caseId: state.caseId,
      action,
      actor,
      snapshot: { amount: checked.value, at: new Date() },
    });
    return { status: result.status };
  }

  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action !== "review" || result.status !== "posted") {
    return { status: result.status };
  }

  // ล็อกบัญชีต้นทางก่อนตรวจยอดและ Post เพื่อป้องกัน 2 รายการแข่งกันโอนจนยอดติดลบ
  await lockFromAccount(tx, row.fromAccountId);
  const checked = await validateReady(tx, row);

  const at = new Date();
  const issued = await numbering.next(tx, "TRF", at);
  const memo = `${issued.number} โอนจาก ${checked.fromAccount.name} ไป ${checked.toAccount.name}${row.note ? ` (${row.note})` : ""}`;
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: TRANSFER,
      sourceId: id,
      occurredOn: checked.transferredOn,
      memo,
      lines: [
        {
          accountKey: checked.toAccount.ledgerKey,
          debit: checked.value,
          financialAccountId: checked.toAccount.id,
        },
        {
          accountKey: checked.fromAccount.ledgerKey,
          credit: checked.value,
          financialAccountId: checked.fromAccount.id,
        },
      ],
    },
    actor.id,
  );
  await tx.transfer.update({
    where: { id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at },
  });
  await record(tx, {
    actorId: actor.id,
    entityType: TRANSFER,
    entityId: id,
    action: "post",
    after: {
      docNumber: issued.number,
      journalEntryId: entryId,
      fromAccountId: checked.fromAccount.id,
      toAccountId: checked.toAccount.id,
      amount: checked.value,
      transferredOn: checked.transferredOn,
    },
    approvalCaseId: state.caseId,
  });
  return { status: result.status, docNumber: issued.number };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<TransferDetail | null> {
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
): Promise<TransferDetail[]> {
  const rows = await tx.transfer.findMany({
    where: f.financialAccountId
      ? { OR: [{ fromAccountId: f.financialAccountId }, { toAccountId: f.financialAccountId }] }
      : undefined,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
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
  if (!detail) throw new TreasuryError("NOT_FOUND", `Transfer ${id} not found`);
  if (detail.status !== "posted" || !detail.journalEntryId || !detail.amount) {
    throw new TreasuryError("INVALID", "Only a posted transfer can be reversed");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: TRANSFER,
    sourceId: id,
    entryId: detail.journalEntryId,
    amount: detail.amount,
    reason,
  });
  return { reversalId };
}
