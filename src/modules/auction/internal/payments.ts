import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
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
import { activeClearingOf, assertSaleOpen, figuresOf } from "./balance";
import { parseDay, parsePastOrToday, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { access as accessSale, loadSale, occurredOnOf } from "./sales";
import { MAX_FILES, PAGE_SIZE, PAYMENT, SALE, UNKNOWN_NAME } from "./types";
import type { PaymentAction, PaymentDetail, PaymentDraftPatch, PaymentMethod, PaymentRow } from "./types";

const METHODS: readonly PaymentMethod[] = ["cash", "transfer", "cheque"];

const include = { sale: { select: { docNumber: true, postedAt: true, partyName: true, party: { select: { name: true } } } } };

async function loadPayment(tx: Tx, id: string) {
  return tx.auctionPayment.findUnique({ where: { id }, include });
}
type DbPayment = NonNullable<Awaited<ReturnType<typeof loadPayment>>>;

const viewCheck = (actor: Actor, row: Pick<DbPayment, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbPayment; state: CaseSummary }> {
  const row = await loadPayment(tx, id);
  const state = row ? (await approval.statusOfMany(tx, PAYMENT, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new AuctionError("NOT_FOUND", `Auction payment ${id} not found`);
  return { row, state };
}

function money(value: string): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new AuctionError("AMOUNT_INVALID", "Invalid amount", ["amount"]);
    throw error;
  }
  if (amount.lte(0)) throw new AuctionError("AMOUNT_INVALID", "The amount must be greater than zero", ["amount"]);
  return amount;
}

/**
 * รับชำระคู่ของยอดขายเงินสด สร้างได้ตอนยอดขายยังเป็นร่าง
 * รับชำระที่ผู้ใช้กดเองยังต้องผ่าน createDraft ซึ่งบังคับให้ยอดขาย Post แล้ว
 */
export async function openCashDraft(tx: Tx, by: Actor, saleId: string): Promise<{ id: string }> {
  assertMaker(by, "create a payment");
  const created = await tx.auctionPayment.create({ data: { saleId, makerId: by.id }, select: { id: true } });
  const { caseId } = await approval.open(tx, {
    recordType: PAYMENT,
    recordId: created.id,
    path: "A",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: PAYMENT,
    entityId: created.id,
    action: "create",
    after: { saleId, companion: true },
    approvalCaseId: caseId,
  });
  return created;
}

export async function createDraft(tx: Tx, by: Actor, i: { saleId: string }): Promise<{ id: string }> {
  assertMaker(by, "create a payment");
  const { state } = await accessSale(tx, by, i.saleId);
  if (state.status !== "posted") throw new AuctionError("NOT_POSTED", "Payment can only be taken on a posted sale");
  await assertSaleOpen(tx, i.saleId);

  const created = await tx.auctionPayment.create({ data: { saleId: i.saleId, makerId: by.id }, select: { id: true } });
  const { caseId } = await approval.open(tx, {
    recordType: PAYMENT,
    recordId: created.id,
    path: "A",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: PAYMENT,
    entityId: created.id,
    action: "create",
    after: { saleId: i.saleId },
    approvalCaseId: caseId,
  });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: PaymentDraftPatch): Promise<void> {
  const row = await loadPayment(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Auction payment ${id} not found`);
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, PAYMENT, [id])).get(id);
  if (state?.status !== "draft") throw new AuctionError("NOT_DRAFT", "Only a draft can be edited");

  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown, dbValue: unknown = afterValue) => {
    data[key] = dbValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };

  if (p.amount !== undefined) set("amount", row.amount?.toFixed(2) ?? null, toDb(money(p.amount)));
  if (p.paidOn !== undefined) {
    const day = parsePastOrToday(p.paidOn);
    set("paidOn", toDay(row.paidOn), day, toDate(day));
  }
  if (p.method !== undefined) {
    if (!METHODS.includes(p.method)) throw new AuctionError("INVALID", "Unknown payment method", ["method"]);
    set("method", row.method, p.method);
  }
  if (p.financialAccountId !== undefined) set("financialAccountId", row.financialAccountId, clean(p.financialAccountId));
  if (p.chequeNo !== undefined) set("chequeNo", row.chequeNo, clean(p.chequeNo));
  if (p.chequeBank !== undefined) set("chequeBank", row.chequeBank, clean(p.chequeBank));
  if (p.chequeDate !== undefined) {
    const day = parseDay(p.chequeDate);
    set("chequeDate", toDay(row.chequeDate), day, toDate(day));
  }
  if (p.note !== undefined) set("note", row.note, clean(p.note));
  if (Object.keys(data).length === 0) return;

  await tx.auctionPayment.update({ where: { id }, data });
  await record(tx, { actorId: by.id, entityType: PAYMENT, entityId: id, action: "update", before, after });
}

/** บัญชีเงินที่รับเงินสด/โอน: ต้องเปิดใช้ ชนิดตรงกับวิธีรับ และมียอดยกมาไม่หลังวันรับเงิน */
async function checkAccount(tx: Tx, method: "cash" | "transfer", accountId: string | null, paidOn: string) {
  if (accountId === null) throw new AuctionError("INCOMPLETE", "Choose the account that received the money", ["financialAccountId"]);
  const account = await treasury.getFinancialAccount(tx, accountId);
  if (!account || !account.active) throw new AuctionError("ACCOUNT_INVALID", "The financial account does not exist or is inactive");
  if (account.type !== (method === "cash" ? "cash" : "bank")) {
    throw new AuctionError("ACCOUNT_INVALID", "The account type does not match the payment method");
  }
  if (!account.openingAsOf || paidOn < account.openingAsOf) {
    throw new AuctionError("PAID_BEFORE_OPENING", "The payment date is before the account's opening balance (or it has none)");
  }
  return account;
}

/** ตรวจความครบของร่างก่อนส่งตรวจ ลำดับ: ครบถ้วน → วันที่ → บัญชี → หลักฐาน */
async function checkForSubmit(tx: Tx, row: DbPayment): Promise<void> {
  const missing = [
    ...(row.amount ? [] : ["amount"]),
    ...(row.paidOn ? [] : ["paidOn"]),
    ...(row.method ? [] : ["method"]),
  ];
  if (missing.length > 0) throw new AuctionError("INCOMPLETE", `Missing: ${missing.join(", ")}`, missing);

  const method = row.method as PaymentMethod;
  const paidOn = toDay(row.paidOn) as string;
  const chequeMissing =
    method === "cheque"
      ? [
          ...(row.chequeNo ? [] : ["chequeNo"]),
          ...(row.chequeBank ? [] : ["chequeBank"]),
          ...(row.chequeDate ? [] : ["chequeDate"]),
        ]
      : [];
  if (chequeMissing.length > 0) throw new AuctionError("INCOMPLETE", `Missing: ${chequeMissing.join(", ")}`, chequeMissing);

  const sale = await loadSale(tx, row.saleId);
  const saleDay = sale ? occurredOnOf(sale) : null;
  if (saleDay && paidOn < saleDay) throw new AuctionError("DATE_ORDER", "The payment date cannot be before the sale date");

  if (method === "cheque") {
    if ((toDay(row.chequeDate) as string) < paidOn) {
      throw new AuctionError("DATE_ORDER", "The cheque date cannot be before the date it was received");
    }
    return;
  }
  await checkAccount(tx, method, row.financialAccountId, paidOn);
  if (method === "transfer") {
    const proof = (await documents.list(tx, PAYMENT, row.id)).some((d) => d.kind === "payment_proof");
    if (!proof) throw new AuctionError("PAYMENT_PROOF_REQUIRED", "Attach the transfer slip before submitting");
  }
}

async function submit(tx: Tx, by: Actor, row: DbPayment, state: CaseSummary): Promise<{ status: Status }> {
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may submit this payment");
  if (state.status !== "draft") {
    // ให้ approval ตัดสินเป็น ILLEGAL_TRANSITION
    return { status: (await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by })).status };
  }
  await checkForSubmit(tx, row);
  const result = await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by });
  await record(tx, {
    actorId: by.id,
    entityType: PAYMENT,
    entityId: row.id,
    action: "submit",
    after: { amount: row.amount?.toFixed(2), method: row.method },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

/**
 * ลงสมุดรายวัน ออกเลขใบรับเงิน และสร้างเช็ค (ถ้าเป็นเช็ค)
 * ล็อกแถวยอดขายก่อนตรวจยอดค้าง เพื่อให้รับชำระสองรายการพร้อมกันรวมกันเกินยอดไม่ได้
 */
async function postPayment(tx: Tx, by: Actor, row: DbPayment, caseId: string): Promise<string> {
  await tx.$queryRaw`SELECT id FROM auction_sales WHERE id = ${row.saleId}::uuid FOR UPDATE`;
  const saleState = (await approval.statusOfMany(tx, SALE, [row.saleId])).get(row.saleId);
  if (saleState?.status !== "posted") throw new AuctionError("NOT_POSTED", "Payment can only be taken on a posted sale");
  await assertSaleOpen(tx, row.saleId);

  const amount = money(row.amount?.toFixed(2) ?? "");
  const outstanding = (await figuresOf(tx, [row.saleId])).get(row.saleId)?.outstanding ?? new Decimal(0);
  if (amount.gt(outstanding)) throw new AuctionError("OVERPAYMENT", "The payment is more than the outstanding amount");

  const method = row.method as PaymentMethod;
  const paidOn = toDay(row.paidOn) as string;
  const account = method === "cheque" ? null : await checkAccount(tx, method, row.financialAccountId, paidOn);

  const at = new Date();
  const issued = await numbering.next(tx, "RCT", at);
  const value = toDb(amount);
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: PAYMENT,
      sourceId: row.id,
      occurredOn: paidOn,
      memo: `${issued.number} ${row.sale.docNumber ?? ""}`.trim(),
      lines: [
        account
          ? { accountKey: account.ledgerKey, debit: value, financialAccountId: account.id }
          : { accountKey: "CHEQUE_PENDING", debit: value },
        { accountKey: "AUCTION_RECEIVABLE", credit: value },
      ],
    },
    by.id,
  );
  await tx.auctionPayment.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at },
  });
  if (method === "cheque") {
    await tx.cheque.create({
      data: {
        sourceType: PAYMENT,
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
    entityType: PAYMENT,
    entityId: row.id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, amount: value, method },
    approvalCaseId: caseId,
  });
  return issued.number;
}

async function run(
  tx: Tx,
  actor: Actor,
  id: string,
  action: PaymentAction,
  i: { reason?: string },
): Promise<{ status: Status; docNumber?: string }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit") return submit(tx, actor, row, state);

  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "review" && result.status === "posted") {
    return { status: result.status, docNumber: await postPayment(tx, actor, row, state.caseId) };
  }
  return { status: result.status };
}

/** ทุกคำสั่งทำใน SAVEPOINT: ถ้าลงบัญชีไม่ได้ (เช่น รับเกินยอดค้าง) สถานะการอนุมัติย้อนกลับทั้งหมด */
export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: PaymentAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  await tx.$executeRaw`SAVEPOINT auction_payment_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT auction_payment_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_payment_act`;
    throw error;
  }
}

function toRow(row: DbPayment, state: CaseSummary, names: Map<string, string>): PaymentRow {
  return {
    id: row.id,
    saleId: row.saleId,
    saleDocNumber: row.sale.docNumber,
    bidderName: nameOnRecord(row.sale.postedAt, row.sale.partyName, row.sale.party.name),
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    amount: row.amount?.toFixed(2) ?? null,
    paidOn: toDay(row.paidOn),
    method: row.method as PaymentMethod | null,
    status: state.status,
    round: state.round,
    docNumber: row.docNumber,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<PaymentDetail> {
  const { row, state } = await access(tx, actor, id);
  const [files, history, reversalRows] = await Promise.all([
    documents.list(tx, PAYMENT, id),
    approval.historyOf(tx, PAYMENT, id),
    reversals.list(tx, { sourceType: PAYMENT, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const latestReversal = reversalRows.at(-1);
  return {
    ...toRow(row, state, names),
    financialAccountId: row.financialAccountId,
    chequeNo: row.chequeNo,
    chequeBank: row.chequeBank,
    chequeDate: toDay(row.chequeDate),
    note: row.note,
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
    reversal: latestReversal
      ? {
          id: latestReversal.id,
          status: latestReversal.status,
          reason: latestReversal.reason,
          docNumber: latestReversal.docNumber,
        }
      : null,
  };
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { saleId?: string; status?: Status; page?: number } = {},
): Promise<{ rows: PaymentRow[]; total: number }> {
  const seesAll =
    can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.auctionPayment.findMany({
    where: { ...(seesAll ? {} : { makerId: actor.id }), ...(f.saleId ? { saleId: f.saleId } : {}) },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(
    tx,
    PAYMENT,
    rows.map((r) => r.id),
  );
  const visible = rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state || !viewCheck(actor, row, state)) return [];
    if (f.status && state.status !== f.status) return [];
    return [{ row, state }];
  });
  const page = pageOf(f.page);
  const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const names = await displayNames(
    tx,
    pageItems.map((p) => p.row.makerId),
  );
  return { rows: pageItems.map((p) => toRow(p.row, p.state, names)), total: visible.length };
}

export async function requestReversal(tx: Tx, by: Actor, id: string, reason: string): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId || row.amount === null) {
    throw new AuctionError("NOT_POSTED", "Only a posted payment can be reversed");
  }
  if (row.method === "cheque") {
    const cheque = await tx.cheque.findUnique({ where: { sourceType_sourceId: { sourceType: PAYMENT, sourceId: id } } });
    if (cheque && (await activeClearingOf(tx, cheque.id)) !== null) {
      throw new AuctionError("CHEQUE_CLEARED", "Reverse the cheque clearing first");
    }
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: PAYMENT,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: row.amount.toFixed(2),
    reason,
  });
  return { reversalId };
}

async function ownDraft(tx: Tx, by: Actor, id: string, what: string) {
  const { row, state } = await access(tx, by, id);
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", `Only the owner may ${what}`);
  if (state.status !== "draft") throw new AuctionError("NOT_DRAFT", "Files can only change while the payment is a draft");
  return row;
}

export async function attachProof(
  tx: Tx,
  by: Actor,
  id: string,
  i: { name: string; bytes: Uint8Array },
): Promise<{ documentId: string }> {
  await ownDraft(tx, by, id, "attach files");
  if ((await documents.list(tx, PAYMENT, id)).length >= MAX_FILES) {
    throw new AuctionError("FILE_LIMIT", `A payment can have at most ${MAX_FILES} files`);
  }
  const { id: documentId } = await documents.attach(tx, by, {
    ownerType: PAYMENT,
    ownerId: id,
    kind: "payment_proof",
    file: i,
  });
  return { documentId };
}

export async function removeProof(tx: Tx, by: Actor, id: string, documentId: string, reason: string): Promise<void> {
  await ownDraft(tx, by, id, "remove files");
  const owned = (await documents.list(tx, PAYMENT, id)).some((d) => d.id === documentId);
  if (!owned) throw new AuctionError("NOT_FOUND", "File not found on this payment");
  await documents.remove(tx, by, documentId, reason);
}

export async function openProof(
  tx: Tx,
  by: Actor,
  id: string,
  documentId: string,
): Promise<{ fileName: string; mime: string; bytes: Uint8Array }> {
  await access(tx, by, id);
  const owned = (await documents.list(tx, PAYMENT, id, { includeRemoved: true })).some((d) => d.id === documentId);
  if (!owned) throw new AuctionError("NOT_FOUND", "File not found on this payment");
  return documents.open(tx, by, documentId);
}
