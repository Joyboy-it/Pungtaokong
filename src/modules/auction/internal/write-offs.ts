import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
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
import { assertSaleOpen, figuresOf } from "./balance";
import { AuctionError } from "./errors";
import { access as accessSale } from "./sales";
import { PAGE_SIZE, SALE, UNKNOWN_NAME, WRITE_OFF } from "./types";
import type { WriteOffAction, WriteOffDetail, WriteOffInput, WriteOffRow } from "./types";

const include = { sale: { select: { docNumber: true, postedAt: true, partyName: true, party: { select: { name: true } } } } };

async function loadWriteOff(tx: Tx, id: string) {
  return tx.auctionWriteOff.findUnique({ where: { id }, include });
}
type DbWriteOff = NonNullable<Awaited<ReturnType<typeof loadWriteOff>>>;

const viewCheck = (actor: Actor, row: Pick<DbWriteOff, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbWriteOff; state: CaseSummary }> {
  const row = await loadWriteOff(tx, id);
  const state = row ? (await approval.statusOfMany(tx, WRITE_OFF, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new AuctionError("NOT_FOUND", `Write-off ${id} not found`);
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

function requiredReason(value: string | undefined): string {
  const reason = clean(value);
  if (reason === null) throw new AuctionError("REASON_REQUIRED", "A reason is required for a write-off", ["reason"]);
  return reason;
}

async function assertWithinOutstanding(tx: Tx, saleId: string, amount: Decimal): Promise<void> {
  const outstanding = (await figuresOf(tx, [saleId])).get(saleId)?.outstanding ?? new Decimal(0);
  if (amount.gt(outstanding)) {
    throw new AuctionError("EXCEEDS_OUTSTANDING", "The write-off is more than the outstanding amount", ["amount"]);
  }
}

export async function createDraft(tx: Tx, by: Actor, i: WriteOffInput): Promise<{ id: string }> {
  assertMaker(by, "create a write-off");
  const { state } = await accessSale(tx, by, i.saleId);
  if (state.status !== "posted") throw new AuctionError("NOT_POSTED", "Only a posted sale can be written off");
  await assertSaleOpen(tx, i.saleId);
  const amount = money(i.amount);
  const reason = requiredReason(i.reason);
  await assertWithinOutstanding(tx, i.saleId, amount);

  const created = await tx.auctionWriteOff.create({
    data: { saleId: i.saleId, amount: toDb(amount), reason, makerId: by.id },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: WRITE_OFF,
    recordId: created.id,
    path: "C",
    amount: toDb(amount),
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: WRITE_OFF,
    entityId: created.id,
    action: "create",
    after: { saleId: i.saleId, amount: toDb(amount), reason },
    approvalCaseId: caseId,
  });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: { amount?: string; reason?: string }): Promise<void> {
  const row = await loadWriteOff(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Write-off ${id} not found`);
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, WRITE_OFF, [id])).get(id);
  if (state?.status !== "draft") throw new AuctionError("NOT_DRAFT", "Only a draft can be edited");

  const data: { amount?: string; reason?: string } = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  if (p.amount !== undefined) {
    const amount = money(p.amount);
    await assertWithinOutstanding(tx, row.saleId, amount);
    data.amount = toDb(amount);
    before.amount = row.amount.toFixed(2);
    after.amount = data.amount;
  }
  if (p.reason !== undefined) {
    data.reason = requiredReason(p.reason);
    before.reason = row.reason;
    after.reason = data.reason;
  }
  if (Object.keys(data).length === 0) return;

  await tx.auctionWriteOff.update({ where: { id }, data });
  await record(tx, { actorId: by.id, entityType: WRITE_OFF, entityId: id, action: "update", before, after });
}

async function submit(tx: Tx, by: Actor, row: DbWriteOff, state: CaseSummary): Promise<{ status: Status }> {
  if (row.makerId !== by.id) throw new AuctionError("FORBIDDEN", "Only the owner may submit this write-off");
  const amount = row.amount.toFixed(2);
  const result = await approval.act(tx, {
    caseId: state.caseId,
    action: "submit",
    actor: by,
    snapshot: { amount, at: new Date() },
  });
  await record(tx, {
    actorId: by.id,
    entityType: WRITE_OFF,
    entityId: row.id,
    action: "submit",
    after: { amount },
    approvalCaseId: state.caseId,
  });
  return { status: result.status };
}

/**
 * ลงสมุดรายวัน: เดบิตหนี้สูญ เครดิตลูกหนี้ ณ วันที่ Post
 * ล็อกแถวยอดขายก่อนตรวจยอดค้าง เพื่อให้ตัดหนี้สูญสองรายการพร้อมกันรวมกันเกินยอดค้างไม่ได้
 */
async function postWriteOff(tx: Tx, by: Actor, row: DbWriteOff, caseId: string): Promise<string> {
  await tx.$queryRaw`SELECT id FROM auction_sales WHERE id = ${row.saleId}::uuid FOR UPDATE`;
  const saleState = (await approval.statusOfMany(tx, SALE, [row.saleId])).get(row.saleId);
  if (saleState?.status !== "posted") throw new AuctionError("NOT_POSTED", "Only a posted sale can be written off");
  await assertSaleOpen(tx, row.saleId);
  const amount = new Decimal(row.amount.toString());
  await assertWithinOutstanding(tx, row.saleId, amount);

  const at = new Date();
  const issued = await numbering.next(tx, "WOF", at);
  const value = toDb(amount);
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: WRITE_OFF,
      sourceId: row.id,
      occurredOn: bangkokDate(at),
      memo: `${issued.number} ${row.sale.docNumber ?? ""}`.trim(),
      lines: [
        { accountKey: "BAD_DEBT_EXPENSE", debit: value },
        { accountKey: "AUCTION_RECEIVABLE", credit: value },
      ],
    },
    by.id,
  );
  await tx.auctionWriteOff.update({
    where: { id: row.id },
    data: { docNumber: issued.number, journalEntryId: entryId, postedAt: at },
  });
  await record(tx, {
    actorId: by.id,
    entityType: WRITE_OFF,
    entityId: row.id,
    action: "post",
    after: { docNumber: issued.number, journalEntryId: entryId, amount: value },
    approvalCaseId: caseId,
  });
  return issued.number;
}

async function run(
  tx: Tx,
  actor: Actor,
  id: string,
  action: WriteOffAction,
  i: { reason?: string },
): Promise<{ status: Status; docNumber?: string }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit") return submit(tx, actor, row, state);

  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "post" && result.status === "posted") {
    return { status: result.status, docNumber: await postWriteOff(tx, actor, row, state.caseId) };
  }
  return { status: result.status };
}

/** ทุกคำสั่งทำใน SAVEPOINT: ถ้าลงบัญชีไม่ได้ (เช่น เกินยอดค้างแล้ว) สถานะการอนุมัติย้อนกลับทั้งหมด */
export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: WriteOffAction,
  i: { reason?: string } = {},
): Promise<{ status: Status; docNumber?: string }> {
  await tx.$executeRaw`SAVEPOINT auction_write_off_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT auction_write_off_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_write_off_act`;
    throw error;
  }
}

function toRow(row: DbWriteOff, state: CaseSummary, names: Map<string, string>): WriteOffRow {
  return {
    id: row.id,
    saleId: row.saleId,
    saleDocNumber: row.sale.docNumber,
    bidderName: nameOnRecord(row.sale.postedAt, row.sale.partyName, row.sale.party.name),
    amount: row.amount.toFixed(2),
    reason: row.reason,
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    status: state.status,
    round: state.round,
    docNumber: row.docNumber,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<WriteOffDetail> {
  const { row, state } = await access(tx, actor, id);
  const [history, reversalRows] = await Promise.all([
    approval.historyOf(tx, WRITE_OFF, id),
    reversals.list(tx, { sourceType: WRITE_OFF, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const latestReversal = reversalRows.at(-1);
  return {
    ...toRow(row, state, names),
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
): Promise<{ rows: WriteOffRow[]; total: number }> {
  const seesAll =
    can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const rows = await tx.auctionWriteOff.findMany({
    where: { ...(seesAll ? {} : { makerId: actor.id }), ...(f.saleId ? { saleId: f.saleId } : {}) },
    include,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(
    tx,
    WRITE_OFF,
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
  if (state.status !== "posted" || !row.journalEntryId) {
    throw new AuctionError("NOT_POSTED", "Only a posted write-off can be reversed");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: WRITE_OFF,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: row.amount.toFixed(2),
    reason,
  });
  return { reversalId };
}
