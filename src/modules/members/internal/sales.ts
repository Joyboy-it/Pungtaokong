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
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { assertMaker, clean, pageOf } from "./access";
import { findOrCreate } from "./codes";
import { MemberError } from "./errors";
import { assertCodeSellable, assertMemberHasNoCode, lockPair } from "./holders";
import { create as createMember, update as updateMember, versionOf } from "./members";
import { MAX_FILES, MEMBER_CODE_SALE, PAGE_SIZE, UNKNOWN_NAME } from "./types";
import type { SaleAction, SaleDetail, SaleDraftPatch, SaleMethod, SaleRow } from "./types";

const METHODS: readonly SaleMethod[] = ["cash", "transfer"];
const include = {
  member: { select: { name: true, phone: true, note: true, photoKey: true } },
  code: { select: { code: true } },
};

const toDay = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);
const toDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

async function load(tx: Tx, id: string) {
  return tx.memberCodeSale.findUnique({ where: { id }, include });
}
type DbSale = NonNullable<Awaited<ReturnType<typeof load>>>;

const viewCheck = (actor: Actor, row: Pick<DbSale, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbSale; state: CaseSummary }> {
  const row = await load(tx, id);
  const state = row ? (await approval.statusOfMany(tx, MEMBER_CODE_SALE, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new MemberError("NOT_FOUND", `Code sale ${id} not found`);
  return { row, state };
}

function money(value: string): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new MemberError("AMOUNT_INVALID", "Invalid amount", ["amount"]);
    throw error;
  }
  if (amount.lte(0)) throw new MemberError("AMOUNT_INVALID", "The amount must be greater than zero", ["amount"]);
  return amount;
}

async function checkAccount(tx: Tx, method: SaleMethod, accountId: string | null, receivedOn: string) {
  if (accountId === null) throw new MemberError("INCOMPLETE", "Choose the account that received the money", ["financialAccountId"]);
  const account = await treasury.getFinancialAccount(tx, accountId);
  if (!account || !account.active) throw new MemberError("ACCOUNT_INVALID", "The financial account does not exist or is inactive");
  if (account.type !== (method === "cash" ? "cash" : "bank")) {
    throw new MemberError("ACCOUNT_INVALID", "The account type does not match the payment method");
  }
  if (!account.openingAsOf || receivedOn < account.openingAsOf) {
    throw new MemberError("PAID_BEFORE_OPENING", "The date is before the account's opening balance (or it has none)");
  }
  return account;
}

export async function createDraft(tx: Tx, by: Actor): Promise<{ id: string }> {
  assertMaker(by, "create a code sale");
  const day = bangkokDate(new Date());
  const created = await tx.memberCodeSale.create({ data: { makerId: by.id, receivedOn: toDate(day) }, select: { id: true } });
  const { caseId } = await approval.open(tx, { recordType: MEMBER_CODE_SALE, recordId: created.id, path: "A", amount: "0.00", makerId: by.id });
  await record(tx, { actorId: by.id, entityType: MEMBER_CODE_SALE, entityId: created.id, action: "create", after: { receivedOn: day }, approvalCaseId: caseId });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: SaleDraftPatch): Promise<{ memberId: string | null }> {
  const row = await load(tx, id);
  if (!row) throw new MemberError("NOT_FOUND", `Code sale ${id} not found`);
  const admin = can(by, "treasury.manage");
  if (!admin && row.makerId !== by.id) throw new MemberError("FORBIDDEN", "Only the owner or a finance administrator may edit this draft");
  const state = (await approval.statusOfMany(tx, MEMBER_CODE_SALE, [id])).get(id);
  if (row.postedAt || state?.status !== "draft") throw new MemberError("NOT_DRAFT", "Only a draft can be edited");

  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown, dbValue: unknown = afterValue) => {
    data[key] = dbValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };

  // ตรวจสมาชิกก่อนสร้างรหัสใหม่ เพื่อไม่ให้ตรวจไม่ผ่านแล้วเหลือรหัสที่สร้างทิ้งไว้
  let memberId = row.memberId;
  if (p.memberId !== undefined) {
    memberId = p.memberId === null ? null : clean(p.memberId);
    if (memberId !== null) {
      if (!(await tx.member.findUnique({ where: { id: memberId }, select: { id: true } }))) {
        throw new MemberError("NOT_FOUND", `Member ${memberId} not found`, ["memberId"]);
      }
      await assertMemberHasNoCode(tx, memberId);
    }
    set("memberId", row.memberId, memberId);
  }
  if (p.member) {
    if (memberId) {
      await updateMember(tx, by, memberId, p.member);
    } else {
      memberId = (await createMember(tx, by, { name: p.member.name ?? "", phone: p.member.phone, note: p.member.note })).id;
      set("memberId", row.memberId, memberId);
    }
  }
  if (p.code !== undefined) {
    const text = p.code === null ? null : clean(p.code);
    if (text === null) {
      set("codeId", row.codeId, null);
    } else {
      const code = await findOrCreate(tx, by, text);
      await assertCodeSellable(tx, code.id);
      set("codeId", row.codeId, code.id);
    }
  }
  if (p.amount !== undefined) set("amount", row.amount?.toFixed(2) ?? null, toDb(money(p.amount)));
  const day = bangkokDate(new Date());
  if (toDay(row.receivedOn) !== day) set("receivedOn", toDay(row.receivedOn), day, toDate(day));
  if (p.method !== undefined) {
    if (!METHODS.includes(p.method)) throw new MemberError("INVALID", "Unknown payment method", ["method"]);
    set("method", row.method, p.method);
  }
  if (p.financialAccountId !== undefined && p.method !== "cash" && row.method !== "cash") {
    set("financialAccountId", row.financialAccountId, clean(p.financialAccountId));
  }
  if ((p.method ?? row.method) === "cash" && row.financialAccountId !== null) {
    set("financialAccountId", row.financialAccountId, null);
  }
  if (p.fromAuction !== undefined && p.fromAuction !== row.fromAuction) {
    set("fromAuction", row.fromAuction, p.fromAuction);
  }
  if (p.note !== undefined) set("note", row.note, clean(p.note));
  if (Object.keys(data).length === 0) return { memberId };
  await tx.memberCodeSale.update({ where: { id }, data });
  await record(tx, { actorId: by.id, entityType: MEMBER_CODE_SALE, entityId: id, action: "update", before, after });
  return { memberId };
}

async function checkForSubmit(tx: Tx, row: DbSale): Promise<void> {
  const missing = [
    ...(row.memberId ? [] : ["memberId"]),
    ...(row.codeId ? [] : ["code"]),
    ...(row.amount ? [] : ["amount"]),
    ...(row.receivedOn ? [] : ["receivedOn"]),
    ...(row.method ? [] : ["method"]),
  ];
  if (missing.length > 0) throw new MemberError("INCOMPLETE", `Missing: ${missing.join(", ")}`, missing);
  await assertMemberHasNoCode(tx, row.memberId as string);
  await assertCodeSellable(tx, row.codeId as string);
  const method = row.method as SaleMethod;
  if (method === "cash") return;
  await checkAccount(tx, method, row.financialAccountId, toDay(row.receivedOn) as string);
  const proof = (await documents.list(tx, MEMBER_CODE_SALE, row.id)).some((d) => d.kind === "payment_proof");
  if (!proof) throw new MemberError("PAYMENT_PROOF_REQUIRED", "Attach the transfer slip before submitting");
}

async function submit(tx: Tx, by: Actor, row: DbSale, state: CaseSummary): Promise<{ status: Status }> {
  if (row.makerId !== by.id) throw new MemberError("FORBIDDEN", "Only the owner may submit this code sale");
  if (state.status !== "draft") {
    return { status: (await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by })).status };
  }
  const day = bangkokDate(new Date());
  let current = row;
  if (toDay(row.receivedOn) !== day) {
    await tx.memberCodeSale.update({ where: { id: row.id }, data: { receivedOn: toDate(day) } });
    await record(tx, { actorId: by.id, entityType: MEMBER_CODE_SALE, entityId: row.id, action: "update", before: { receivedOn: toDay(row.receivedOn) }, after: { receivedOn: day } });
    current = { ...row, receivedOn: toDate(day) };
  }
  await checkForSubmit(tx, current);
  const result = await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by });
  await record(tx, {
    actorId: by.id,
    entityType: MEMBER_CODE_SALE,
    entityId: row.id,
    action: "submit",
    after: { amount: row.amount?.toFixed(2), method: row.method, code: row.code?.code },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

async function postSale(tx: Tx, by: Actor, row: DbSale, caseId: string): Promise<string> {
  if (!row.memberId || !row.codeId || !row.member || !row.code) {
    throw new MemberError("INCOMPLETE", "The sale has no member or code", ["memberId", "code"]);
  }
  const method = row.method as SaleMethod;
  const receivedOn = toDay(row.receivedOn) as string;
  const amount = money(row.amount?.toFixed(2) ?? "");
  // ล็อกก่อนตรวจ เพื่อไม่ให้สองใบที่ถึงขั้นตรวจพร้อมกันขายรหัสเดียวกันได้ทั้งคู่
  await lockPair(tx, row.codeId, row.memberId);
  await assertCodeSellable(tx, row.codeId);
  await assertMemberHasNoCode(tx, row.memberId);
  const account = method === "transfer" ? await checkAccount(tx, method, row.financialAccountId, receivedOn) : null;
  const at = new Date();
  const issued = await numbering.next(tx, "MEM", at);
  const value = toDb(amount);
  const memberName = row.member.name;
  const codeText = row.code.code;
  const debit = account
    ? { accountKey: account.ledgerKey, debit: value, financialAccountId: account.id }
    : { accountKey: "CASH", debit: value };
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: MEMBER_CODE_SALE,
      sourceId: row.id,
      occurredOn: receivedOn,
      memo: `${issued.number} ${memberName} รหัส ${codeText}`,
      lines: [debit, { accountKey: "MEMBER_CODE_REVENUE", credit: value }],
    },
    by.id,
  );
  await tx.memberCodeSale.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at, memberName, codeText },
  });
  await record(tx, {
    actorId: by.id,
    entityType: MEMBER_CODE_SALE,
    entityId: row.id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, amount: value, method, code: codeText },
    approvalCaseId: caseId,
  });
  return issued.number;
}

async function run(tx: Tx, actor: Actor, id: string, action: SaleAction, i: { reason?: string }): Promise<{ status: Status; docNumber?: string }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit") return submit(tx, actor, row, state);
  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "review" && result.status === "posted") {
    return { status: result.status, docNumber: await postSale(tx, actor, row, state.caseId) };
  }
  return { status: result.status };
}

export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: SaleAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  await tx.$executeRaw`SAVEPOINT member_code_sale_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT member_code_sale_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT member_code_sale_act`;
    throw error;
  }
}

function toRow(row: DbSale, state: CaseSummary, names: Map<string, string>): SaleRow {
  const posted = row.postedAt !== null;
  return {
    id: row.id,
    memberId: row.memberId,
    memberName: posted ? row.memberName : (row.member?.name ?? null),
    codeId: row.codeId,
    codeText: posted ? row.codeText : (row.code?.code ?? null),
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    amount: row.amount?.toFixed(2) ?? null,
    receivedOn: toDay(row.receivedOn),
    method: row.method as SaleMethod | null,
    fromAuction: row.fromAuction,
    status: state.status,
    round: state.round,
    docNumber: row.docNumber,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<SaleDetail> {
  const { row, state } = await access(tx, actor, id);
  const [files, history, reversalRows] = await Promise.all([
    documents.list(tx, MEMBER_CODE_SALE, id),
    approval.historyOf(tx, MEMBER_CODE_SALE, id),
    reversals.list(tx, { sourceType: MEMBER_CODE_SALE, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const latest = reversalRows.at(-1);
  return {
    ...toRow(row, state, names),
    financialAccountId: row.financialAccountId,
    note: row.note,
    memberPhone: row.member?.phone ?? null,
    memberNote: row.member?.note ?? null,
    memberPhotoVersion: versionOf(row.member?.photoKey ?? null),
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

export async function list(
  tx: Tx,
  actor: Actor,
  f: { status?: Status; page?: number; q?: string } = {},
): Promise<{ rows: SaleRow[]; total: number; totalAmount: string; counts: Record<Status, number> & { all: number } }> {
  const seesAll = can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.memberCodeSale.findMany({
    where: seesAll ? {} : { makerId: actor.id },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(tx, MEMBER_CODE_SALE, rows.map((r) => r.id));
  const q = clean(f.q)?.toLowerCase() ?? null;
  const matches = (row: DbSale) => {
    if (q === null) return true;
    const name = (row.postedAt ? row.memberName : row.member?.name) ?? "";
    const code = (row.postedAt ? row.codeText : row.code?.code) ?? "";
    return name.toLowerCase().includes(q) || code.includes(q) || (row.member?.phone ?? "").includes(q);
  };
  const visible = rows.flatMap((row) => {
    const state = states.get(row.id);
    return state && viewCheck(actor, row, state) && matches(row) ? [{ row, state }] : [];
  });
  const counts = { ...EMPTY_COUNTS, all: visible.length };
  for (const item of visible) counts[item.state.status] += 1;
  const filtered = f.status ? visible.filter(({ state }) => state.status === f.status) : visible;
  const page = pageOf(f.page);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const names = await displayNames(tx, pageItems.map((p) => p.row.makerId));
  const totalAmount = filtered.reduce((sum, item) => (item.row.amount ? sum.plus(item.row.amount) : sum), new Decimal(0));
  return {
    rows: pageItems.map((p) => toRow(p.row, p.state, names)),
    total: filtered.length,
    totalAmount: totalAmount.toFixed(2),
    counts,
  };
}

export async function requestReversal(tx: Tx, by: Actor, id: string, reason: string): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId || row.amount === null) {
    throw new MemberError("NOT_POSTED", "Only a posted code sale can be reversed");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: MEMBER_CODE_SALE,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: row.amount.toFixed(2),
    reason,
  });
  return { reversalId };
}

async function ownDraft(tx: Tx, by: Actor, id: string) {
  const { row, state } = await access(tx, by, id);
  if (row.makerId !== by.id) throw new MemberError("FORBIDDEN", "Only the owner may change files");
  if (state.status !== "draft") throw new MemberError("NOT_DRAFT", "Files can only change while the code sale is a draft");
  return row;
}

export async function attachProof(tx: Tx, by: Actor, id: string, i: { name: string; bytes: Uint8Array }): Promise<{ documentId: string }> {
  await ownDraft(tx, by, id);
  if ((await documents.list(tx, MEMBER_CODE_SALE, id)).length >= MAX_FILES) throw new MemberError("FILE_LIMIT", "Too many files");
  const { id: documentId } = await documents.attach(tx, by, { ownerType: MEMBER_CODE_SALE, ownerId: id, kind: "payment_proof", file: i });
  return { documentId };
}

export async function openProof(tx: Tx, by: Actor, id: string, documentId: string): Promise<{ fileName: string; mime: string; bytes: Uint8Array }> {
  await access(tx, by, id);
  const owned = (await documents.list(tx, MEMBER_CODE_SALE, id, { includeRemoved: true })).some((d) => d.id === documentId);
  if (!owned) throw new MemberError("NOT_FOUND", "File not found on this code sale");
  return documents.open(tx, by, documentId);
}
