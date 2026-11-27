import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, sumMoney, toDb } from "@/lib/money";
import { approval, canView } from "@/modules/approval";
import type { CaseSummary, Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { reversals } from "@/modules/reversals";
import { assertMaker, clean, pageOf } from "./access";
import { figuresOf } from "./balance";
import { addDays, parseDay, parsePastOrToday, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { DEFAULT_DUE_DAYS, PAGE_SIZE, SALE, UNKNOWN_NAME } from "./types";
import type {
  OpeningSaleInput,
  SaleAction,
  SaleDetail,
  SaleDraftPatch,
  SaleItemInput,
  SaleKind,
  SaleRow,
} from "./types";

const include = {
  items: { orderBy: { position: "asc" as const } },
  event: { select: { name: true, heldOn: true } },
  bidder: { select: { code: true, name: true, anonymizedAt: true } },
};

export async function loadSale(tx: Tx, id: string) {
  return tx.auctionSale.findUnique({ where: { id }, include });
}
export type DbSale = NonNullable<Awaited<ReturnType<typeof loadSale>>>;

const dec = (value: { toString(): string }) => new Decimal(value.toString());

function totalOf(row: DbSale): Decimal {
  return row.kind === "opening" ? dec(row.openingAmount ?? 0) : sumMoney(row.items.map((item) => dec(item.price)));
}

/** วันที่ลงสมุดรายวัน: วันประมูล หรือวันยกมา */
export const occurredOnOf = (row: DbSale): string | null => toDay(row.kind === "opening" ? row.asOf : (row.event?.heldOn ?? null));

const viewCheck = (actor: Actor, row: Pick<DbSale, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
export async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbSale; state: CaseSummary }> {
  const row = await loadSale(tx, id);
  const state = row ? (await approval.statusOfMany(tx, SALE, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new AuctionError("NOT_FOUND", `Auction sale ${id} not found`);
  return { row, state };
}

function money(value: string, field: string): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new AuctionError("AMOUNT_INVALID", "Invalid amount", [field]);
    throw error;
  }
  if (amount.lte(0)) throw new AuctionError("AMOUNT_INVALID", "The amount must be greater than zero", [field]);
  return amount;
}

function validItems(items: SaleItemInput[]) {
  return items.map((item) => {
    const description = clean(item.description);
    if (description === null) throw new AuctionError("INCOMPLETE", "Each item needs a description", ["items"]);
    return { description, price: toDb(money(item.price, "items")) };
  });
}

async function usableBidder(tx: Tx, bidderId: string) {
  const bidder = await tx.bidder.findUnique({ where: { id: bidderId }, select: { anonymizedAt: true } });
  if (!bidder) throw new AuctionError("NOT_FOUND", `Bidder ${bidderId} not found`);
  if (bidder.anonymizedAt) throw new AuctionError("INVALID", "A sale cannot be made to an anonymized bidder", ["bidderId"]);
}

export async function createDraft(tx: Tx, by: Actor, i: { eventId: string; bidderId: string }): Promise<{ id: string }> {
  assertMaker(by, "create a sale");
  const event = await tx.auctionEvent.findUnique({ where: { id: i.eventId }, select: { heldOn: true } });
  if (!event) throw new AuctionError("NOT_FOUND", `Auction event ${i.eventId} not found`);
  await usableBidder(tx, i.bidderId);

  const dueOn = addDays(toDay(event.heldOn) as string, DEFAULT_DUE_DAYS);
  const created = await tx.auctionSale.create({
    data: { kind: "sale", eventId: i.eventId, bidderId: i.bidderId, dueOn: toDate(dueOn), makerId: by.id },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: SALE,
    recordId: created.id,
    path: "A",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: SALE,
    entityId: created.id,
    action: "create",
    after: { kind: "sale", eventId: i.eventId, bidderId: i.bidderId, dueOn },
    approvalCaseId: caseId,
  });
  return created;
}

export async function createOpening(tx: Tx, by: Actor, i: OpeningSaleInput): Promise<{ id: string }> {
  assertMaker(by, "create an opening sale");
  const amount = toDb(money(i.amount, "amount"));
  const asOf = parsePastOrToday(i.asOf ?? "");
  const dueOn = parseDay(i.dueOn ?? "");
  if (dueOn < asOf) throw new AuctionError("DATE_ORDER", "The due date cannot be before the opening date");
  await usableBidder(tx, i.bidderId);

  const created = await tx.auctionSale.create({
    data: {
      kind: "opening",
      bidderId: i.bidderId,
      asOf: toDate(asOf),
      openingAmount: amount,
      dueOn: toDate(dueOn),
      note: clean(i.note),
      makerId: by.id,
    },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: SALE,
    recordId: created.id,
    path: "B",
    amount,
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: SALE,
    entityId: created.id,
    action: "create",
    after: { kind: "opening", bidderId: i.bidderId, amount, asOf, dueOn },
    approvalCaseId: caseId,
  });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: SaleDraftPatch): Promise<void> {
  const row = await loadSale(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Auction sale ${id} not found`);
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, SALE, [id])).get(id);
  if (state?.status !== "draft") throw new AuctionError("NOT_DRAFT", "Only a draft can be edited");

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const data: { dueOn?: Date; note?: string | null } = {};

  const items = p.items === undefined ? undefined : validItems(p.items);
  if (items !== undefined && row.kind === "opening") {
    throw new AuctionError("INVALID", "An opening sale has no items", ["items"]);
  }
  if (p.dueOn !== undefined) {
    const dueOn = parseDay(p.dueOn);
    const earliest = occurredOnOf(row) as string;
    if (dueOn < earliest) throw new AuctionError("DATE_ORDER", "The due date cannot be before the auction date");
    data.dueOn = toDate(dueOn);
    before.dueOn = toDay(row.dueOn);
    after.dueOn = dueOn;
  }
  if (p.note !== undefined) {
    data.note = clean(p.note);
    before.note = row.note;
    after.note = data.note;
  }

  if (Object.keys(data).length > 0) await tx.auctionSale.update({ where: { id }, data });
  if (items !== undefined) {
    await tx.auctionSaleItem.deleteMany({ where: { saleId: id } });
    await tx.auctionSaleItem.createMany({ data: items.map((item, position) => ({ saleId: id, position, ...item })) });
    before.items = row.items.map((item) => ({ description: item.description, price: item.price.toFixed(2) }));
    after.items = items;
  }
  if (Object.keys(after).length > 0) {
    await record(tx, { actorId: by.id, entityType: SALE, entityId: id, action: "update", before, after });
  }
}

async function submit(
  tx: Tx,
  by: Actor,
  row: DbSale,
  state: CaseSummary,
): Promise<{ status: Status }> {
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may submit this sale");
  if (state.status !== "draft") {
    // ให้ approval ตัดสินเป็น ILLEGAL_TRANSITION
    return { status: (await approval.act(tx, { caseId: state.caseId, action: "submit", actor: by })).status };
  }
  if (row.kind === "sale" && row.items.length === 0) {
    throw new AuctionError("INCOMPLETE", "Add at least one item before submitting", ["items"]);
  }
  // วันประมูลของรอบอาจถูกแก้หลังตั้งวันครบกำหนดไว้แล้ว ตรวจซ้ำก่อนส่ง
  const heldOn = row.kind === "sale" ? toDay(row.event?.heldOn ?? null) : null;
  if (heldOn && (toDay(row.dueOn) as string) < heldOn) {
    throw new AuctionError("DATE_ORDER", "The due date cannot be before the auction date", ["dueOn"]);
  }
  const total = toDb(totalOf(row));
  const result = await approval.act(tx, {
    caseId: state.caseId,
    action: "submit",
    actor: by,
    ...(row.kind === "opening" ? { snapshot: { amount: total, at: new Date() } } : {}),
  });
  await record(tx, {
    actorId: by.id,
    entityType: SALE,
    entityId: row.id,
    action: "submit",
    after: { total },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

/** ลงสมุดรายวันและออกเลขที่ ทำในธุรกรรมเดียวกับการเปลี่ยนสถานะเป็น posted */
async function postSale(tx: Tx, by: Actor, row: DbSale, caseId: string): Promise<string> {
  const at = new Date();
  const opening = row.kind === "opening";
  const issued = await numbering.next(tx, opening ? "OPN" : "SAL", at);
  const amount = toDb(totalOf(row));
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: SALE,
      sourceId: row.id,
      occurredOn: occurredOnOf(row) as string,
      memo: `${issued.number} ${row.bidder.code}`,
      lines: [
        { accountKey: "AUCTION_RECEIVABLE", debit: amount },
        { accountKey: opening ? "OPENING_BALANCE_EQUITY" : "AUCTION_REVENUE", credit: amount },
      ],
    },
    by.id,
  );
  await tx.auctionSale.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at },
  });
  await record(tx, {
    actorId: by.id,
    entityType: SALE,
    entityId: row.id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, total: amount },
    approvalCaseId: caseId,
  });
  return issued.number;
}

async function run(
  tx: Tx,
  actor: Actor,
  id: string,
  action: SaleAction,
  i: { reason?: string },
): Promise<{ status: Status; docNumber?: string }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit") return submit(tx, actor, row, state);

  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (result.status === "posted" && (action === "review" || action === "post")) {
    return { status: result.status, docNumber: await postSale(tx, actor, row, state.caseId) };
  }
  return { status: result.status };
}

/**
 * ทุกคำสั่งทำใน SAVEPOINT: ถ้าขั้นใดล้ม (เช่น ลงบัญชีไม่ได้) สถานะการอนุมัติและผลข้างเคียงทั้งหมดย้อนกลับ
 * แม้ผู้เรียกจะห่อด้วย transaction ของตัวเองแล้วจับ error ไว้
 */
export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: SaleAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  await tx.$executeRaw`SAVEPOINT auction_sale_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT auction_sale_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_sale_act`;
    throw error;
  }
}

function toRow(row: DbSale, state: CaseSummary, names: Map<string, string>): SaleRow {
  return {
    id: row.id,
    kind: row.kind as SaleKind,
    docNumber: row.docNumber,
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    eventId: row.eventId,
    eventName: row.event?.name ?? null,
    bidderId: row.bidderId,
    bidderCode: row.bidder.code,
    bidderName: row.bidder.name,
    dueOn: toDay(row.dueOn) as string,
    total: toDb(totalOf(row)),
    status: state.status,
    round: state.round,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<SaleDetail> {
  const { row, state } = await access(tx, actor, id);
  const [history, reversalRows, figures] = await Promise.all([
    approval.historyOf(tx, SALE, id),
    reversals.list(tx, { sourceType: SALE, sourceId: id }),
    figuresOf(tx, [id]),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const figure = figures.get(id);
  const latestReversal = reversalRows.at(-1);
  return {
    ...toRow(row, state, names),
    asOf: toDay(row.asOf),
    occurredOn: occurredOnOf(row),
    note: row.note,
    items: row.items.map((item) => ({ id: item.id, description: item.description, price: item.price.toFixed(2) })),
    history: history.map((h) => ({
      round: h.round,
      action: h.action,
      actorId: h.actorId,
      actorName: names.get(h.actorId) ?? UNKNOWN_NAME,
      reason: h.reason,
      at: h.at,
    })),
    journalEntryId: row.journalEntryId,
    paid: toDb(figure?.paid ?? new Decimal(0)),
    writtenOff: toDb(figure?.writtenOff ?? new Decimal(0)),
    outstanding: toDb(figure?.outstanding ?? new Decimal(0)),
    reversed: figure?.reversed ?? false,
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
  f: { eventId?: string; bidderId?: string; status?: Status; page?: number } = {},
): Promise<{ rows: SaleRow[]; total: number }> {
  const seesAll =
    can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.auctionSale.findMany({
    where: {
      ...(seesAll ? {} : { makerId: actor.id }),
      ...(f.eventId ? { eventId: f.eventId } : {}),
      ...(f.bidderId ? { bidderId: f.bidderId } : {}),
    },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(
    tx,
    SALE,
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

/** ยอดค้าง = ยอดขาย − รับชำระใช้งานอยู่ − หนี้สูญใช้งานอยู่ */
export async function outstanding(tx: Tx, saleId: string): Promise<string> {
  const figure = (await figuresOf(tx, [saleId])).get(saleId);
  if (!figure) throw new AuctionError("NOT_FOUND", `Auction sale ${saleId} not found`);
  return toDb(figure.outstanding);
}

export async function requestReversal(tx: Tx, by: Actor, id: string, reason: string): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId) {
    throw new AuctionError("NOT_POSTED", "Only a posted sale can be reversed");
  }
  const figure = (await figuresOf(tx, [id])).get(id);
  if (figure && (figure.paid.gt(0) || figure.writtenOff.gt(0))) {
    throw new AuctionError("HAS_ACTIVE_CHILDREN", "Reverse the payments and write-offs of this sale first");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: SALE,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: toDb(totalOf(row)),
    reason,
  });
  return { reversalId };
}
