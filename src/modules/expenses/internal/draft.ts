import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, formatQuantity, lineAmount, parseMoney, parseQuantity, toDb } from "@/lib/money";
import { approval } from "@/modules/approval";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { parsePastOrToday, toDay } from "./days";
import { ExpenseError } from "./errors";
import { loadRow } from "./read";
import type { ExpenseDbRow } from "./read";
import { RECORD_TYPE } from "./types";
import type { ExpenseDraftInput } from "./types";

const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
};

async function validLines(tx: Tx, lines: NonNullable<ExpenseDraftInput["lines"]>) {
  const parsed = lines.map((line) => {
    if ((line.quantity === undefined) !== (line.unitPrice === undefined)) {
      throw new ExpenseError("AMOUNT_INVALID", "Quantity and unit price must be given together");
    }
    let amount: Decimal;
    let quantity: Decimal;
    let unitPrice: Decimal;
    try {
      amount = parseMoney(line.amount);
      if (line.quantity === undefined || line.unitPrice === undefined) {
        quantity = new Decimal(1);
        unitPrice = amount;
      } else {
        quantity = parseQuantity(line.quantity);
        unitPrice = parseMoney(line.unitPrice);
        if (unitPrice.lte(0) || !lineAmount(quantity, unitPrice).eq(amount)) {
          throw new ExpenseError("AMOUNT_INVALID", "Line amount must equal quantity times unit price");
        }
      }
    } catch (error) {
      if (error instanceof MoneyError) throw new ExpenseError("AMOUNT_INVALID", "Invalid amount on an expense line");
      throw error;
    }
    if (amount.lte(0)) throw new ExpenseError("AMOUNT_INVALID", "Each line must be greater than zero");
    return {
      categoryId: line.categoryId,
      description: (line.description ?? "").trim(),
      quantity: quantity.toFixed(3),
      unitPrice: toDb(unitPrice),
      amount: toDb(amount),
    };
  });

  const ids = [...new Set(parsed.map((l) => l.categoryId))];
  if (ids.length > 0) {
    const found = await tx.category.findMany({ where: { id: { in: ids } }, select: { id: true, kind: true, active: true } });
    const parents = await tx.category.findMany({
      where: { parentId: { in: ids }, active: true },
      select: { parentId: true },
    });
    const hasChildren = new Set(parents.map((p) => p.parentId));
    const usable = new Set(found.filter((c) => c.kind === "expense" && c.active && !hasChildren.has(c.id)).map((c) => c.id));
    if (ids.some((id) => !usable.has(id))) {
      throw new ExpenseError("CATEGORY_INVALID", "A line uses a category that is unknown, inactive, not an expense category, or has sub-categories");
    }
  }
  return parsed;
}

/** เขียนเฉพาะฟิลด์ที่ส่งมา คืนค่าก่อน/หลังของฟิลด์ที่แตะ (ไว้ลง audit) */
async function applyPatch(
  tx: Tx,
  row: ExpenseDbRow,
  p: ExpenseDraftInput,
): Promise<{ before: Record<string, unknown>; after: Record<string, unknown> }> {
  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown, dbValue: unknown = afterValue) => {
    data[key] = dbValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };

  if (p.payee !== undefined) set("payee", row.payee, clean(p.payee));
  if (p.vendorRef !== undefined) set("vendorRef", row.vendorRef, clean(p.vendorRef));
  if (p.description !== undefined) set("description", row.description, clean(p.description));
  if (p.backdatedReason !== undefined) set("backdatedReason", row.backdatedReason, clean(p.backdatedReason));
  if (p.noEvidenceReason !== undefined) set("noEvidenceReason", row.noEvidenceReason, clean(p.noEvidenceReason));
  if (p.duplicateAckReason !== undefined) set("duplicateAckReason", row.duplicateAckReason, clean(p.duplicateAckReason));
  if (p.expenseDate !== undefined) {
    const day = parsePastOrToday(p.expenseDate);
    set("expenseDate", toDay(row.expenseDate), day, new Date(`${day}T00:00:00.000Z`));
  }

  const lines = p.lines === undefined ? undefined : await validLines(tx, p.lines);

  if (Object.keys(data).length > 0) await tx.expense.update({ where: { id: row.id }, data });
  if (lines !== undefined) {
    await tx.expenseLine.deleteMany({ where: { expenseId: row.id } });
    await tx.expenseLine.createMany({
      data: lines.map((l, position) => ({ expenseId: row.id, position, ...l })),
    });
    const audited = (l: { categoryId: string; description: string; quantity: string; unitPrice: string; amount: string }) => ({
      ...l,
      quantity: formatQuantity(new Decimal(l.quantity)),
    });
    before.lines = row.lines.map((l) =>
      audited({
        categoryId: l.categoryId,
        description: l.description,
        quantity: l.quantity.toString(),
        unitPrice: (l.unitPrice ?? l.amount).toFixed(2),
        amount: l.amount.toFixed(2),
      }),
    );
    after.lines = lines.map(audited);
  }
  return { before, after };
}

export async function createDraft(tx: Tx, by: Actor, i: ExpenseDraftInput = {}): Promise<{ id: string }> {
  if (!can(by, "record.create")) {
    throw new ExpenseError("FORBIDDEN", "Only a maker may create an expense");
  }
  const created = await tx.expense.create({ data: { makerId: by.id }, select: { id: true } });
  const { caseId } = await approval.open(tx, {
    recordType: RECORD_TYPE,
    recordId: created.id,
    path: "C",
    amount: "0.00",
    makerId: by.id,
  });
  const row = (await loadRow(tx, created.id)) as ExpenseDbRow;
  const { after } = await applyPatch(tx, row, i);
  await record(tx, {
    actorId: by.id,
    entityType: "expense",
    entityId: created.id,
    action: "create",
    after,
    approvalCaseId: caseId,
  });
  return created;
}

export async function saveDraft(tx: Tx, by: Actor, id: string, p: ExpenseDraftInput): Promise<void> {
  const row = await loadRow(tx, id);
  if (!row) throw new ExpenseError("NOT_FOUND", `Expense ${id} not found`);
  if (row.makerId !== by.id) throw new ExpenseError("FORBIDDEN", "Only the owner may edit this draft");
  const state = (await approval.statusOfMany(tx, RECORD_TYPE, [id])).get(id);
  if (state?.status !== "draft") throw new ExpenseError("NOT_DRAFT", "Only a draft can be edited");

  const { before, after } = await applyPatch(tx, row, p);
  await record(tx, { actorId: by.id, entityType: "expense", entityId: id, action: "update", before, after });
}
