import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { CaseSummary, Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { documents } from "@/modules/documents";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { nameOnRecord } from "@/modules/parties";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { assertMaker, clean, pageOf } from "./access";
import { parseDay, seasonOf, toDate, toDay } from "./days";
import { DonationError } from "./errors";
import { ANONYMOUS_NAME, DONATION, MAX_FILES, PAGE_SIZE, UNKNOWN_NAME } from "./types";
import type { DonationAction, DonationDetail, DonationDraftPatch, DonationMethod, DonationRow } from "./types";

const METHODS: readonly DonationMethod[] = ["cash", "transfer"];
const include = { party: { select: { name: true, anonymizedAt: true } } };

async function load(tx: Tx, id: string) {
  return tx.donation.findUnique({ where: { id }, include });
}
type DbDonation = NonNullable<Awaited<ReturnType<typeof load>>>;

const viewCheck = (actor: Actor, row: Pick<DbDonation, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbDonation; state: CaseSummary }> {
  const row = await load(tx, id);
  const state = row ? (await approval.statusOfMany(tx, DONATION, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new DonationError("NOT_FOUND", `Donation ${id} not found`);
  return { row, state };
}

function money(value: string): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new DonationError("AMOUNT_INVALID", "Invalid amount", ["amount"]);
    throw error;
  }
  if (amount.lte(0)) throw new DonationError("AMOUNT_INVALID", "The amount must be greater than zero", ["amount"]);
  return amount;
}

async function usableDonor(tx: Tx, donorId: string | null): Promise<string | null> {
  if (donorId === null) return null;
  const party = await tx.party.findUnique({ where: { id: donorId }, select: { anonymizedAt: true } });
  if (!party) throw new DonationError("NOT_FOUND", `Donor ${donorId} not found`, ["donorId"]);
  if (party.anonymizedAt) throw new DonationError("INVALID", "An anonymized party cannot be chosen", ["donorId"]);
  return donorId;
}

async function checkAccount(tx: Tx, method: "cash" | "transfer", accountId: string | null, receivedOn: string) {
  if (accountId === null) throw new DonationError("INCOMPLETE", "Choose the account that received the money", ["financialAccountId"]);
  const account = await treasury.getFinancialAccount(tx, accountId);
  if (!account || !account.active) throw new DonationError("ACCOUNT_INVALID", "The financial account does not exist or is inactive");
  if (account.type !== (method === "cash" ? "cash" : "bank")) {
    throw new DonationError("ACCOUNT_INVALID", "The account type does not match the payment method");
  }
  if (!account.openingAsOf || receivedOn < account.openingAsOf) {
    throw new DonationError("PAID_BEFORE_OPENING", "The date is before the account's opening balance (or it has none)");
  }
  return account;
}

export async function createDraft(tx: Tx, by: Actor): Promise<{ id: string }> {
  assertMaker(by, "create a donation");
  const day = bangkokDate(new Date());
  const created = await tx.donation.create({ data: { makerId: by.id, receivedOn: toDate(day) }, select: { id: true } });
  const { caseId } = await approval.open(tx, { recordType: DONATION, recordId: created.id, path: "A", amount: "0.00", makerId: by.id });
  await record(tx, { actorId: by.id, entityType: DONATION, entityId: created.id, action: "create", after: { receivedOn: day }, approvalCaseId: caseId });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: DonationDraftPatch): Promise<void> {
  const row = await load(tx, id);
  if (!row) throw new DonationError("NOT_FOUND", `Donation ${id} not found`);
  const admin = can(by, "treasury.manage");
  if (!admin && row.makerId !== by.id) throw new DonationError("FORBIDDEN", "Only the owner or a finance administrator may edit this draft");
  const state = (await approval.statusOfMany(tx, DONATION, [id])).get(id);
  if (row.postedAt || state?.status !== "draft") throw new DonationError("NOT_DRAFT", "Only a draft can be edited");

  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown, dbValue: unknown = afterValue) => {
    data[key] = dbValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };
  if (p.donorId !== undefined) set("partyId", row.partyId, await usableDonor(tx, p.donorId === null ? null : clean(p.donorId)));
  if (p.amount !== undefined) set("amount", row.amount?.toFixed(2) ?? null, toDb(money(p.amount)));
  const day = bangkokDate(new Date());
  if (toDay(row.receivedOn) !== day) set("receivedOn", toDay(row.receivedOn), day, toDate(day));
  if (p.method !== undefined) {
    if (!METHODS.includes(p.method)) throw new DonationError("INVALID", "Unknown payment method", ["method"]);
    set("method", row.method, p.method);
  }
  if (p.financialAccountId !== undefined && p.method !== "cash" && row.method !== "cash") {
    set("financialAccountId", row.financialAccountId, clean(p.financialAccountId));
  }
  if ((p.method ?? row.method) === "cash" && row.financialAccountId !== null) {
    set("financialAccountId", row.financialAccountId, null);
  }
  if (p.chequeNo !== undefined) set("chequeNo", row.chequeNo, clean(p.chequeNo));
  if (p.chequeBank !== undefined) set("chequeBank", row.chequeBank, clean(p.chequeBank));
  if (p.chequeDate !== undefined) {
    const day = parseDay(p.chequeDate);
    set("chequeDate", toDay(row.chequeDate), day, toDate(day));
  }
  if (p.note !== undefined) set("note", row.note, clean(p.note));
  if (Object.keys(data).length === 0) return;
  await tx.donation.update({ where: { id }, data });
  await record(tx, { actorId: by.id, entityType: DONATION, entityId: id, action: "update", before, after });
}

async function checkForSubmit(tx: Tx, row: DbDonation): Promise<void> {
  const missing = [...(row.amount ? [] : ["amount"]), ...(row.receivedOn ? [] : ["receivedOn"]), ...(row.method ? [] : ["method"])];
  if (missing.length > 0) throw new DonationError("INCOMPLETE", `Missing: ${missing.join(", ")}`, missing);
  const method = row.method as DonationMethod;
  if (method === "cheque") throw new DonationError("INVALID", "Donations cannot be received by cheque");
  const receivedOn = toDay(row.receivedOn) as string;
  if (method === "cash") return;
  await checkAccount(tx, method, row.financialAccountId, receivedOn);
  if (method === "transfer") {
    const proof = (await documents.list(tx, DONATION, row.id)).some((d) => d.kind === "payment_proof");
    if (!proof) throw new DonationError("PAYMENT_PROOF_REQUIRED", "Attach the transfer slip before submitting");
  }
}

async function submit(tx: Tx, by: Actor, row: DbDonation, state: CaseSummary): Promise<{ status: Status }> {
  if (row.makerId !== by.id) throw new DonationError("FORBIDDEN", "Only the owner may submit this donation");
  if (state.status !== "draft") {
    return { status: (await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by })).status };
  }
  const day = bangkokDate(new Date());
  let current = row;
  if (toDay(row.receivedOn) !== day) {
    await tx.donation.update({ where: { id: row.id }, data: { receivedOn: toDate(day) } });
    await record(tx, { actorId: by.id, entityType: DONATION, entityId: row.id, action: "update", before: { receivedOn: toDay(row.receivedOn) }, after: { receivedOn: day } });
    current = { ...row, receivedOn: toDate(day) };
  }
  await checkForSubmit(tx, current);
  const result = await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by });
  await record(tx, {
    actorId: by.id,
    entityType: DONATION,
    entityId: row.id,
    action: "submit",
    after: { amount: row.amount?.toFixed(2), method: row.method },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

async function postDonation(tx: Tx, by: Actor, row: DbDonation, caseId: string): Promise<string> {
  const method = row.method as DonationMethod;
  const receivedOn = toDay(row.receivedOn) as string;
  const amount = money(row.amount?.toFixed(2) ?? "");
  const account = method === "transfer" ? await checkAccount(tx, method, row.financialAccountId, receivedOn) : null;
  const at = new Date();
  const issued = await numbering.next(tx, "DON", at);
  const value = toDb(amount);
  const donorName = nameOnRecord(row.postedAt, row.partyName, row.party?.name ?? ANONYMOUS_NAME);
  const debit =
    method === "cash"
      ? { accountKey: "CASH", debit: value }
      : account
        ? { accountKey: account.ledgerKey, debit: value, financialAccountId: account.id }
        : { accountKey: "CHEQUE_PENDING", debit: value };
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: DONATION,
      sourceId: row.id,
      occurredOn: receivedOn,
      memo: `${issued.number} ${donorName}`,
      lines: [
        debit,
        { accountKey: "DONATION_REVENUE", credit: value },
      ],
    },
    by.id,
  );
  await tx.donation.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at, partyName: donorName },
  });
  if (method === "cheque") {
    await tx.cheque.create({
      data: {
        sourceType: DONATION,
        sourceId: row.id,
        chequeNo: row.chequeNo as string,
        bank: row.chequeBank as string,
        chequeDate: row.chequeDate as Date,
        amount: value,
      },
    });
  }
  await record(tx, {
    actorId: by.id,
    entityType: DONATION,
    entityId: row.id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, amount: value, method },
    approvalCaseId: caseId,
  });
  return issued.number;
}

async function run(tx: Tx, actor: Actor, id: string, action: DonationAction, i: { reason?: string }): Promise<{ status: Status; docNumber?: string }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit") return submit(tx, actor, row, state);
  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "review" && result.status === "posted") {
    return { status: result.status, docNumber: await postDonation(tx, actor, row, state.caseId) };
  }
  return { status: result.status };
}

export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: DonationAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  await tx.$executeRaw`SAVEPOINT donation_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT donation_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT donation_act`;
    throw error;
  }
}

function toRow(row: DbDonation, state: CaseSummary, names: Map<string, string>): DonationRow {
  return {
    id: row.id,
    donorId: row.partyId,
    donorName: nameOnRecord(row.postedAt, row.partyName, row.party?.name ?? ANONYMOUS_NAME),
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    amount: row.amount?.toFixed(2) ?? null,
    receivedOn: toDay(row.receivedOn),
    method: row.method as DonationMethod | null,
    status: state.status,
    round: state.round,
    docNumber: row.docNumber,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<DonationDetail> {
  const { row, state } = await access(tx, actor, id);
  const [files, history, reversalRows] = await Promise.all([
    documents.list(tx, DONATION, id),
    approval.historyOf(tx, DONATION, id),
    reversals.list(tx, { sourceType: DONATION, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const latest = reversalRows.at(-1);
  const day = toDay(row.receivedOn);
  return {
    ...toRow(row, state, names),
    financialAccountId: row.financialAccountId,
    chequeNo: row.chequeNo,
    chequeBank: row.chequeBank,
    chequeDate: toDay(row.chequeDate),
    note: row.note,
    seasonKey: day ? seasonOf(day).key : null,
    seasonLabel: day ? seasonOf(day).label : null,
    files,
    history: history.map((h) => ({
      round: h.round,
      action: h.action,
      actorId: h.actorId,
      actorName: names.get(h.actorId) ?? UNKNOWN_NAME,
      reason: h.reason,
      at: h.at,
    })),
    journalEntryId: row.journalEntryId,
    reversed: reversalRows.some((r) => r.postedAt !== null),
    reversal: latest ? { id: latest.id, status: latest.status, reason: latest.reason, docNumber: latest.docNumber } : null,
  };
}

const EMPTY_COUNTS: Record<Status, number> = {
  draft: 0,
  pending_review: 0,
  pending_approval: 0,
  approved: 0,
  posted: 0,
  rejected: 0,
  cancelled: 0,
};

export type DonationListFilter = {
  season?: string;
  page?: number;
  status?: Status;
  from?: string;
  to?: string;
  /** ค่าว่างคือไม่กรอง null คือไม่ระบุชื่อ */
  donorId?: string | null;
  method?: DonationMethod;
};

export async function list(
  tx: Tx,
  actor: Actor,
  f: DonationListFilter = {},
): Promise<{
  rows: DonationRow[];
  total: number;
  totalAmount: string;
  counts: Record<Status, number> & { all: number };
  donors: { id: string; name: string }[];
}> {
  const seesAll = can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.donation.findMany({
    where: seesAll ? {} : { makerId: actor.id },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(tx, DONATION, rows.map((r) => r.id));
  const visible = rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state || !viewCheck(actor, row, state)) return [];
    const day = toDay(row.receivedOn);
    if (f.season && (!day || seasonOf(day).key !== f.season)) return [];
    return [{ row, state }];
  });
  const donorNames = new Map<string, string>();
  for (const { row } of visible) {
    const donorId = row.partyId ?? "none";
    if (!donorNames.has(donorId)) donorNames.set(donorId, nameOnRecord(row.postedAt, row.partyName, row.party?.name ?? ANONYMOUS_NAME));
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "th");
  const narrowed = visible.filter(({ row }) => {
    const day = toDay(row.receivedOn);
    if ((f.from || f.to) && !day) return false;
    if (f.from && day && day < f.from) return false;
    if (f.to && day && day > f.to) return false;
    if (f.donorId === null && row.partyId !== null) return false;
    if (f.donorId && row.partyId !== f.donorId) return false;
    if (f.method && row.method !== f.method) return false;
    return true;
  });
  const counts = { ...EMPTY_COUNTS, all: narrowed.length };
  for (const item of narrowed) counts[item.state.status] += 1;
  const filtered = f.status ? narrowed.filter(({ state }) => state.status === f.status) : narrowed;
  const page = pageOf(f.page);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const names = await displayNames(tx, pageItems.map((p) => p.row.makerId));
  const totalAmount = filtered.reduce((sum, item) => (item.row.amount ? sum.plus(item.row.amount) : sum), new Decimal(0));
  return {
    rows: pageItems.map((p) => toRow(p.row, p.state, names)),
    total: filtered.length,
    totalAmount: totalAmount.toFixed(2),
    counts,
    donors: [...donorNames].map(([id, name]) => ({ id, name })).sort(byName),
  };
}

export async function requestReversal(tx: Tx, by: Actor, id: string, reason: string): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId || row.amount === null) {
    throw new DonationError("NOT_POSTED", "Only a posted donation can be reversed");
  }
  if (row.method === "cheque") {
    const cheque = await tx.cheque.findUnique({ where: { sourceType_sourceId: { sourceType: DONATION, sourceId: id } } });
    if (cheque) {
      const clearing = await tx.chequeClearing.findFirst({ where: { chequeId: cheque.id, postedAt: { not: null } } });
      if (clearing) {
        const reversed = await tx.reversal.findFirst({ where: { sourceType: "cheque_clearing", sourceId: clearing.id, postedAt: { not: null } } });
        if (!reversed) throw new DonationError("CHEQUE_CLEARED", "Reverse the cheque clearing first");
      }
    }
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: DONATION,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: row.amount.toFixed(2),
    reason,
  });
  return { reversalId };
}

async function ownDraft(tx: Tx, by: Actor, id: string) {
  const { row, state } = await access(tx, by, id);
  if (row.makerId !== by.id) throw new DonationError("FORBIDDEN", "Only the owner may change files");
  if (state.status !== "draft") throw new DonationError("NOT_DRAFT", "Files can only change while the donation is a draft");
  return row;
}

export async function attachProof(tx: Tx, by: Actor, id: string, i: { name: string; bytes: Uint8Array }): Promise<{ documentId: string }> {
  await ownDraft(tx, by, id);
  if ((await documents.list(tx, DONATION, id)).length >= MAX_FILES) throw new DonationError("FILE_LIMIT", "Too many files");
  const { id: documentId } = await documents.attach(tx, by, { ownerType: DONATION, ownerId: id, kind: "payment_proof", file: i });
  return { documentId };
}

export async function openProof(tx: Tx, by: Actor, id: string, documentId: string): Promise<{ fileName: string; mime: string; bytes: Uint8Array }> {
  await access(tx, by, id);
  const owned = (await documents.list(tx, DONATION, id, { includeRemoved: true })).some((d) => d.id === documentId);
  if (!owned) throw new DonationError("NOT_FOUND", "File not found on this donation");
  return documents.open(tx, by, documentId);
}
