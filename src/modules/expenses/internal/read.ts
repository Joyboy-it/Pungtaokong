import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { formatQuantity, sumMoney, toDb } from "@/lib/money";
import { approval, canView } from "@/modules/approval";
import type { CaseSummary, Status } from "@/modules/approval";
import { documents } from "@/modules/documents";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { settings } from "@/modules/settings";
import { toDay } from "./days";
import { ExpenseError } from "./errors";
import { PAGE_SIZE, RECORD_TYPE } from "./types";
import type { ExpenseDetail, ExpenseFlag, ExpenseRow, PaymentMethod } from "./types";

export const UNKNOWN_NAME = "ไม่ทราบชื่อ";

export async function loadRow(tx: Tx, id: string) {
  return tx.expense.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });
}
export type ExpenseDbRow = NonNullable<Awaited<ReturnType<typeof loadRow>>>;

export function totalOf(row: ExpenseDbRow): Decimal {
  return sumMoney(row.lines.map((l) => new Decimal(l.amount.toString())));
}

/** ธงจากเหตุผลที่บันทึกไว้ในรายการ */
export function flagsOf(row: Pick<ExpenseDbRow, "backdatedReason" | "noEvidenceReason" | "duplicateAckReason">): ExpenseFlag[] {
  return [
    ...(row.backdatedReason ? (["backdated"] as const) : []),
    ...(row.noEvidenceReason ? (["no_evidence"] as const) : []),
    ...(row.duplicateAckReason ? (["duplicate"] as const) : []),
  ];
}

export const viewCheck = (actor: Actor, row: Pick<ExpenseDbRow, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
export async function access(
  tx: Tx,
  actor: Actor,
  id: string,
): Promise<{ row: ExpenseDbRow; state: CaseSummary }> {
  const row = await loadRow(tx, id);
  const state = row ? (await approval.statusOfMany(tx, RECORD_TYPE, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) {
    throw new ExpenseError("NOT_FOUND", `Expense ${id} not found`);
  }
  return { row, state };
}

function toRow(row: ExpenseDbRow, state: CaseSummary, names: Map<string, string>): ExpenseRow {
  return {
    id: row.id,
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    payee: row.payee,
    vendorRef: row.vendorRef,
    expenseDate: toDay(row.expenseDate),
    total: toDb(totalOf(row)),
    status: state.status,
    round: state.round,
    flags: flagsOf(row),
    docNumber: row.docNumber,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
  };
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<ExpenseDetail> {
  const { row, state } = await access(tx, actor, id);
  const [files, history, categories, reversalRows] = await Promise.all([
    documents.list(tx, RECORD_TYPE, id),
    approval.historyOf(tx, RECORD_TYPE, id),
    settings.listCategories(tx, { kind: "expense" }),
    reversals.list(tx, { sourceType: RECORD_TYPE, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const latestReversal = reversalRows.at(-1);

  return {
    ...toRow(row, state, names),
    description: row.description,
    backdatedReason: row.backdatedReason,
    noEvidenceReason: row.noEvidenceReason,
    duplicateAckReason: row.duplicateAckReason,
    lines: row.lines.map((l) => ({
      id: l.id,
      categoryId: l.categoryId,
      categoryName: categoryName.get(l.categoryId) ?? UNKNOWN_NAME,
      description: l.description,
      quantity: formatQuantity(new Decimal(l.quantity.toString())),
      unitPrice: (l.unitPrice ?? l.amount).toFixed(2),
      amount: l.amount.toFixed(2),
    })),
    files,
    history: history.map((h) => ({
      round: h.round,
      action: h.action,
      actorId: h.actorId,
      actorName: names.get(h.actorId) ?? UNKNOWN_NAME,
      reason: h.reason,
      at: h.at,
    })),
    payment:
      row.journalEntryId && row.paidOn && row.financialAccountId && row.method
        ? {
            paidOn: toDay(row.paidOn) as string,
            financialAccountId: row.financialAccountId,
            method: row.method as PaymentMethod,
            chequeNo: row.chequeNo,
            chequeDate: toDay(row.chequeDate),
            journalEntryId: row.journalEntryId,
          }
        : null,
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
  f: { page?: number; status?: Status[]; from?: string; to?: string } = {},
): Promise<{ rows: ExpenseRow[]; total: number; counts: Record<Status, number> & { all: number } }> {
  const seesAll = can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view") || can(actor, "audit.view");
  const dateRange = f.from || f.to ? { ...(f.from ? { gte: new Date(`${f.from}T00:00:00.000Z`) } : {}), ...(f.to ? { lte: new Date(`${f.to}T00:00:00.000Z`) } : {}) } : undefined;
  const rows = await tx.expense.findMany({
    where: { ...(seesAll ? {} : { makerId: actor.id }), ...(dateRange ? { expenseDate: dateRange } : {}) },
    include: { lines: { orderBy: { position: "asc" } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  const states = await approval.statusOfMany(tx, RECORD_TYPE, rows.map((r) => r.id));
  const dated = rows.flatMap((row) => {
    const state = states.get(row.id);
    if (!state || !viewCheck(actor, row, state)) return [];
    return [{ row, state }];
  });
  const counts = { ...EMPTY_COUNTS, all: dated.length };
  for (const item of dated) counts[item.state.status] += 1;
  const visible = f.status && f.status.length > 0 ? dated.filter((item) => f.status?.includes(item.state.status)) : dated;

  const page = Math.max(1, Math.floor(f.page ?? 1));
  const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const names = await displayNames(tx, pageItems.map((p) => p.row.makerId));
  return { rows: pageItems.map((p) => toRow(p.row, p.state, names)), total: visible.length, counts };
}
