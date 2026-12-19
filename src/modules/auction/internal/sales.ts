import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, sumMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { CaseSummary, Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { numbering } from "@/modules/numbering";
import { nameOnRecord } from "@/modules/parties";
import { reversals } from "@/modules/reversals";
import { assertMaker, clean, pageOf } from "./access";
import { figuresOf, lineAmount } from "./balance";
import { addDays, parseDay, parsePastOrToday, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { seasonOf } from "./season";
import { DEFAULT_DUE_DAYS, PAGE_SIZE, PAYMENT, SALE, UNKNOWN_NAME } from "./types";
import type {
  OpeningSaleInput,
  SaleAction,
  SaleDetail,
  SaleDraftPatch,
  SaleItemInput,
  SaleKind,
  SaleRow,
  SaleSort,
  SaleStatusFilter,
  SaleSummary,
  SaleTypeFilter,
  Settlement,
} from "./types";

const include = {
  items: { orderBy: { position: "asc" as const } },
  party: { select: { code: true, name: true, anonymizedAt: true } },
};

export async function loadSale(tx: Tx, id: string) {
  return tx.auctionSale.findUnique({ where: { id }, include });
}
export type DbSale = NonNullable<Awaited<ReturnType<typeof loadSale>>>;

const dec = (value: { toString(): string }) => new Decimal(value.toString());

function totalOf(row: DbSale): Decimal {
  return row.kind === "opening" ? dec(row.openingAmount ?? 0) : sumMoney(row.items.map((item) => lineAmount(item.price, item.quantity)));
}

async function paymentsApi() {
  return import("./payments");
}

/** วันที่ลงสมุดรายวัน: วันประมูล หรือวันยกมา */
export const occurredOnOf = (row: DbSale): string | null => toDay(row.kind === "opening" ? row.asOf : row.heldOn);

const seasonKeyOf = (row: DbSale): string | null => {
  const day = occurredOnOf(row);
  return day ? seasonOf(day).key : null;
};
const seasonLabelOf = (row: DbSale): string | null => {
  const day = occurredOnOf(row);
  return day ? seasonOf(day).label : null;
};

const viewCheck = (actor: Actor, row: Pick<DbSale, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
export async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbSale; state: CaseSummary }> {
  const row = await loadSale(tx, id);
  const state = row ? (await approval.statusOfMany(tx, SALE, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new AuctionError("NOT_FOUND", `Auction sale ${id} not found`);
  return { row, state };
}

function money(value: string, field: string, allowZero = false): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new AuctionError("AMOUNT_INVALID", "Invalid amount", [field]);
    throw error;
  }
  if (amount.lt(0) || (!allowZero && amount.lte(0))) {
    throw new AuctionError("AMOUNT_INVALID", allowZero ? "The amount must not be negative" : "The amount must be greater than zero", [field]);
  }
  return amount;
}

async function validItems(tx: Tx, items: SaleItemInput[]) {
  const products = await tx.auctionProduct.findMany({ where: { id: { in: items.map((item) => item.productId) } } });
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.map((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new AuctionError("AMOUNT_INVALID", "Quantity must be a whole number of at least 1", ["quantity"]);
    }
    const product = byId.get(item.productId);
    if (!product) throw new AuctionError("NOT_FOUND", `Product ${item.productId} not found`, ["productId"]);
    if (product.status !== "active") throw new AuctionError("INVALID", "An inactive product cannot be sold", ["productId"]);
    return {
      productId: product.id,
      description: product.name,
      location: product.location,
      unit: product.unit,
      note: clean(item.note),
      quantity: item.quantity,
      price: toDb(money(item.price, "items", true)),
      cost: product.cost,
    };
  });
}

/** คัดลอกชื่อ สถานที่ หน่วย และต้นทุนจากทะเบียนตอน Post ราคา จำนวน และหมายเหตุคงค่าที่ผู้ทำกรอก */
async function snapshotItems(tx: Tx, row: DbSale): Promise<void> {
  if (row.kind !== "sale") return;
  for (const item of row.items) {
    if (!item.productId) continue;
    const product = await tx.auctionProduct.findUnique({ where: { id: item.productId } });
    if (!product || product.status !== "active") {
      throw new AuctionError("INVALID", "An inactive product cannot be sold", ["productId"]);
    }
    await tx.auctionSaleItem.update({
      where: { id: item.id },
      data: { description: product.name, location: product.location, unit: product.unit, cost: product.cost },
    });
  }
}

/** ยอดขายเงินสดมีรับชำระคู่ที่ยอดเท่ากับยอดขาย วันรับเป็นวันประมูล และบันทึกพร้อมกันตอนผู้ตรวจยืนยัน */
async function syncCash(tx: Tx, by: Actor, row: DbSale): Promise<DbSale> {
  const payments = await paymentsApi();
  if (row.settlement !== "cash") {
    if (row.cashPaymentId) {
      const state = (await approval.statusOfMany(tx, PAYMENT, [row.cashPaymentId])).get(row.cashPaymentId);
      if (state?.status === "draft") {
        await approval.act(tx, { caseId: state.caseId, action: "cancel", actor: by, reason: "เปลี่ยนเป็นผ่อนชำระ" });
      }
      await tx.auctionSale.update({ where: { id: row.id }, data: { cashPaymentId: null, cashAccountId: null } });
    }
    return (await loadSale(tx, row.id)) ?? row;
  }

  const heldOn = toDay(row.heldOn);
  if (!heldOn) throw new AuctionError("INCOMPLETE", "A cash sale needs an auction date", ["settlement"]);
  if (heldOn > bangkokDate(new Date())) throw new AuctionError("DATE_FUTURE", "Cash cannot be taken for an auction date in the future", ["settlement"]);
  if (!row.cashAccountId) return row;

  const total = totalOf(row);
  if (total.lte(0)) return row;

  let paymentId = row.cashPaymentId;
  if (!paymentId) {
    const created = await payments.openCashDraft(tx, by, row.id);
    paymentId = created.id;
    await tx.auctionSale.update({ where: { id: row.id }, data: { cashPaymentId: paymentId } });
  }
  await payments.saveDraft(tx, by, paymentId, {
    amount: toDb(total),
    paidOn: heldOn,
    method: "cash",
    financialAccountId: row.cashAccountId,
    note: "รับเงินสดเต็มจำนวน",
  });
  return (await loadSale(tx, row.id)) ?? row;
}

async function usableBidder(tx: Tx, bidderId: string) {
  const bidder = await tx.party.findUnique({ where: { id: bidderId }, select: { anonymizedAt: true } });
  if (!bidder) throw new AuctionError("NOT_FOUND", `Bidder ${bidderId} not found`);
  if (bidder.anonymizedAt) throw new AuctionError("INVALID", "A sale cannot be made to an anonymized bidder", ["bidderId"]);
}

export async function createDraft(tx: Tx, by: Actor, i: { heldOn: string; bidderId: string }): Promise<{ id: string }> {
  assertMaker(by, "create a sale");
  const heldOn = parsePastOrToday(i.heldOn ?? "");
  await usableBidder(tx, i.bidderId);

  const dueOn = addDays(heldOn, DEFAULT_DUE_DAYS);
  const created = await tx.auctionSale.create({
    data: { kind: "sale", heldOn: toDate(heldOn), partyId: i.bidderId, dueOn: toDate(dueOn), settlement: "installment", makerId: by.id },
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
    after: { kind: "sale", heldOn, bidderId: i.bidderId, dueOn },
    approvalCaseId: caseId,
  });
  return created;
}

export async function createOpening(tx: Tx, by: Actor, i: OpeningSaleInput): Promise<{ id: string }> {
  assertMaker(by, "create an opening sale");
  const amount = toDb(money(i.amount, "amount"));
  const asOf = parsePastOrToday(i.asOf ?? "");
  const dueOn = i.dueOn ? parseDay(i.dueOn) : asOf;
  if (dueOn < asOf) throw new AuctionError("DATE_ORDER", "The due date cannot be before the opening date");
  await usableBidder(tx, i.bidderId);

  const created = await tx.auctionSale.create({
    data: {
      kind: "opening",
      partyId: i.bidderId,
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
    path: "C",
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
  const data: { dueOn?: Date; note?: string | null; settlement?: Settlement; cashAccountId?: string | null } = {};

  const items = p.items === undefined ? undefined : await validItems(tx, p.items);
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
  if (p.settlement !== undefined) {
    if (row.kind !== "sale") throw new AuctionError("INVALID", "An opening sale has no settlement", ["settlement"]);
    if (p.settlement !== "cash" && p.settlement !== "installment") {
      throw new AuctionError("INVALID", "Unknown settlement", ["settlement"]);
    }
    data.settlement = p.settlement;
    before.settlement = row.settlement;
    after.settlement = p.settlement;
    if (p.settlement === "installment") data.cashAccountId = null;
  }
  if (p.cashAccountId !== undefined && data.settlement !== "installment") {
    data.cashAccountId = clean(p.cashAccountId);
    before.cashAccountId = row.cashAccountId;
    after.cashAccountId = data.cashAccountId;
  }

  if (Object.keys(data).length > 0) await tx.auctionSale.update({ where: { id }, data });
  if (items !== undefined) {
    await tx.auctionSaleItem.deleteMany({ where: { saleId: id } });
    await tx.auctionSaleItem.createMany({ data: items.map((item, position) => ({ saleId: id, position, ...item })) });
    before.items = row.items.map((item) => ({ description: item.description, price: item.price.toFixed(2), quantity: item.quantity }));
    after.items = items.map((item) => ({ productId: item.productId, price: item.price, quantity: item.quantity, note: item.note }));
  }
  if (Object.keys(after).length > 0) {
    await record(tx, { actorId: by.id, entityType: SALE, entityId: id, action: "update", before, after });
  }
  const fresh = await loadSale(tx, id);
  if (fresh && fresh.kind === "sale") await syncCash(tx, by, fresh);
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
  if (row.kind === "sale" && totalOf(row).lte(0)) {
    throw new AuctionError("AMOUNT_INVALID", "The sale total must be greater than zero", ["items"]);
  }
  // ตรวจวันครบกำหนดกับวันประมูลซ้ำก่อนส่ง
  const heldOn = row.kind === "sale" ? toDay(row.heldOn) : null;
  if (heldOn && (toDay(row.dueOn) as string) < heldOn) {
    throw new AuctionError("DATE_ORDER", "The due date cannot be before the auction date", ["dueOn"]);
  }
  let current = row;
  if (row.kind === "sale") {
    if (row.settlement === "cash") {
      if (!row.cashAccountId) throw new AuctionError("INCOMPLETE", "Choose the cash account", ["financialAccountId"]);
      current = await syncCash(tx, by, row);
      if (!current.cashPaymentId) throw new AuctionError("INCOMPLETE", "The cash payment could not be prepared", ["settlement"]);
      const payments = await paymentsApi();
      await payments.act(tx, by, current.cashPaymentId, "submit");
    }
  }
  const total = toDb(totalOf(current));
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
      memo: `${issued.number} ${row.party.name}`,
      lines: [
        { accountKey: "AUCTION_RECEIVABLE", debit: amount },
        { accountKey: opening ? "OPENING_BALANCE_EQUITY" : "AUCTION_REVENUE", credit: amount },
      ],
    },
    by.id,
  );
  await tx.auctionSale.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at, partyName: row.party.name },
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
  if ((action === "sendBack" || action === "reject") && row.settlement === "cash" && row.cashPaymentId) {
    const payments = await paymentsApi();
    await payments.act(tx, actor, row.cashPaymentId, action, { reason: i.reason });
  }
  if (result.status === "posted" && (action === "review" || action === "post")) {
    await snapshotItems(tx, row);
    const fresh = (await loadSale(tx, id)) ?? row;
    const docNumber = await postSale(tx, actor, fresh, state.caseId);
    if (fresh.settlement === "cash" && fresh.cashPaymentId) {
      const payments = await paymentsApi();
      await payments.act(tx, actor, fresh.cashPaymentId, "review");
    }
    return { status: result.status, docNumber };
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

/** บันทึกและลงบัญชียอดขายประมูลปกติทันทีจากร่าง (ไม่ผ่านขั้นส่งตรวจ) เพื่อออกเลขเอกสารและพิมพ์บิลได้เลย */
export async function postDirect(
  tx: Tx,
  actor: Actor,
  id: string,
): Promise<{ status: "posted"; docNumber: string }> {
  await tx.$executeRaw`SAVEPOINT auction_sale_post_direct`;
  try {
    const { row, state } = await access(tx, actor, id);
    if (row.makerId !== actor.id) throw new AuctionError("FORBIDDEN", "Only the owner may post this sale");
    if (row.kind !== "sale") throw new AuctionError("INVALID", "Opening sales require the approval workflow");
    if (state.status !== "draft") throw new AuctionError("NOT_DRAFT", "Only a draft can be posted directly");
    if (row.items.length === 0) throw new AuctionError("INCOMPLETE", "Add at least one item before posting", ["items"]);
    if (totalOf(row).lte(0)) throw new AuctionError("AMOUNT_INVALID", "The sale total must be greater than zero", ["items"]);

    const heldOn = toDay(row.heldOn);
    if (heldOn && (toDay(row.dueOn) as string) < heldOn) {
      throw new AuctionError("DATE_ORDER", "The due date cannot be before the auction date", ["dueOn"]);
    }

    let current = row;
    if (row.settlement === "cash") {
      if (!row.cashAccountId) throw new AuctionError("INCOMPLETE", "Choose the cash account", ["financialAccountId"]);
      current = await syncCash(tx, actor, row);
      if (!current.cashPaymentId) throw new AuctionError("INCOMPLETE", "The cash payment could not be prepared", ["settlement"]);
    }

    const total = toDb(totalOf(current));
    await approval.postDirect(tx, { caseId: state.caseId, actor, amount: total });
    await snapshotItems(tx, current);
    const fresh = (await loadSale(tx, id)) ?? current;
    const docNumber = await postSale(tx, actor, fresh, state.caseId);

    if (fresh.settlement === "cash" && fresh.cashPaymentId) {
      const payments = await paymentsApi();
      await payments.postDirect(tx, actor, fresh.cashPaymentId);
    }

    await tx.$executeRaw`RELEASE SAVEPOINT auction_sale_post_direct`;
    return { status: "posted", docNumber };
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_sale_post_direct`;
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
    heldOn: toDay(row.heldOn),
    bidderId: row.partyId,
    bidderCode: row.party.code,
    bidderName: nameOnRecord(row.postedAt, row.partyName, row.party.name),
    dueOn: toDay(row.dueOn) as string,
    total: toDb(totalOf(row)),
    itemCount: row.items.length,
    settlement: (row.settlement as Settlement | null) ?? null,
    seasonKey: seasonKeyOf(row),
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
    settlement: (row.settlement as Settlement | null) ?? null,
    cashAccountId: row.cashAccountId,
    cashPaymentId: row.cashPaymentId,
    seasonKey: seasonKeyOf(row),
    seasonLabel: seasonLabelOf(row),
    items: row.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      description: item.description,
      location: item.location,
      unit: item.unit,
      note: item.note,
      quantity: item.quantity,
      price: item.price.toFixed(2),
      cost: item.cost.toFixed(2),
      lineTotal: toDb(lineAmount(item.price, item.quantity)),
    })),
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

const IN_PROGRESS: readonly Status[] = ["draft", "pending_review", "pending_approval", "approved"];

function matchesStatus(status: Status, filter: SaleStatusFilter): boolean {
  if (filter === "in_progress") return IN_PROGRESS.includes(status);
  return status === filter;
}

function matchesType(row: DbSale, filter: SaleTypeFilter): boolean {
  if (filter === "opening") return row.kind === "opening";
  if (filter === "cash") return row.kind === "sale" && row.settlement === "cash";
  return row.kind === "sale" && row.settlement !== "cash";
}

function matchesQuery(row: DbSale, needle: string): boolean {
  const name = nameOnRecord(row.postedAt, row.partyName, row.party.name).toLowerCase();
  const code = row.party.code.toLowerCase();
  const doc = (row.docNumber ?? "").toLowerCase();
  return name.includes(needle) || code.includes(needle) || doc.includes(needle);
}

async function loadVisible(tx: Tx, actor: Actor, bidderId?: string) {
  const seesAll =
    can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.auctionSale.findMany({
    where: {
      ...(seesAll ? {} : { makerId: actor.id }),
      ...(bidderId ? { partyId: bidderId } : {}),
    },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(
    tx,
    SALE,
    rows.map((r) => r.id),
  );
  return rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state || !viewCheck(actor, row, state)) return [];
    return [{ row, state }];
  });
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: {
    bidderId?: string;
    status?: SaleStatusFilter;
    season?: string;
    q?: string;
    type?: SaleTypeFilter;
    sort?: SaleSort;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<{ rows: SaleRow[]; total: number }> {
  const needle = clean(f.q)?.toLowerCase() ?? null;
  const allVisible = await loadVisible(tx, actor, f.bidderId);
  const visible = allVisible.filter(({ row, state }) => {
    if (f.status && !matchesStatus(state.status, f.status)) return false;
    if (f.season && seasonKeyOf(row) !== f.season) return false;
    if (f.type && !matchesType(row, f.type)) return false;
    if (needle && !matchesQuery(row, needle)) return false;
    return true;
  });

  if (f.sort === "held_desc") {
    visible.sort((a, b) => (occurredOnOf(b.row) ?? "").localeCompare(occurredOnOf(a.row) ?? "") || b.row.createdAt.getTime() - a.row.createdAt.getTime());
  } else if (f.sort === "total_desc") {
    visible.sort((a, b) => totalOf(b.row).comparedTo(totalOf(a.row)) || b.row.createdAt.getTime() - a.row.createdAt.getTime());
  } else if (f.sort === "due_asc") {
    visible.sort((a, b) => (toDay(a.row.dueOn) ?? "").localeCompare(toDay(b.row.dueOn) ?? "") || b.row.createdAt.getTime() - a.row.createdAt.getTime());
  }

  const page = pageOf(f.page);
  const size = f.pageSize ? Math.min(100, Math.max(1, Math.floor(f.pageSize))) : PAGE_SIZE;
  const pageItems = visible.slice((page - 1) * size, page * size);
  const names = await displayNames(
    tx,
    pageItems.map((p) => p.row.makerId),
  );
  return { rows: pageItems.map((p) => toRow(p.row, p.state, names)), total: visible.length };
}

export async function summary(tx: Tx, actor: Actor): Promise<SaleSummary> {
  const visible = await loadVisible(tx, actor);
  let draft = 0;
  let pending = 0;
  let posted = 0;
  let cash = 0;
  let installment = 0;
  let opening = 0;
  const postedTotals: Decimal[] = [];

  for (const { row, state } of visible) {
    if (state.status === "draft") draft++;
    else if (state.status === "pending_review" || state.status === "pending_approval" || state.status === "approved") pending++;
    else if (state.status === "posted") {
      posted++;
      postedTotals.push(totalOf(row));
    }

    if (row.kind === "opening") opening++;
    else if (row.settlement === "cash") cash++;
    else installment++;
  }

  return {
    all: visible.length,
    draft,
    pending,
    posted,
    cash,
    installment,
    opening,
    postedTotal: toDb(sumMoney(postedTotals)),
  };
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
