"use server";

import { z } from "zod";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { expenses } from "@/modules/expenses";
import type { ExpenseDraftInput, ExpensePreview } from "@/modules/expenses";
import { INVALID_INPUT, runAction } from "../run-action";
import type { ActionResult } from "../run-action";

const idSchema = z.string().uuid();
const text = (max: number) => z.string().max(max);
const optionalText = (max: number) => z.string().max(max).nullable().optional();

const patchSchema = z.object({
  payee: text(200).optional(),
  vendorRef: optionalText(100),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  purposeId: idSchema.nullable().optional(),
  description: optionalText(1000),
  backdatedReason: optionalText(1000),
  noEvidenceReason: optionalText(1000),
  duplicateAckReason: optionalText(1000),
  lines: z
    .array(z.object({ categoryId: idSchema, description: text(500), amount: text(40) }))
    .max(100)
    .optional(),
});

const isMaker = (actor: Actor) => can(actor, "record.create");

export async function createExpenseDraftAction(): Promise<({ ok: true; id: string }) | { ok: false; message: string }> {
  return runAction<{ id: string }>(isMaker, (tx, actor) => expenses.createDraft(tx, actor, {}));
}

export async function saveExpenseDraftAction(input: { id: string; patch: ExpenseDraftInput }): Promise<ActionResult> {
  const parsed = z.object({ id: idSchema, patch: patchSchema }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => expenses.saveDraft(tx, actor, parsed.data.id, parsed.data.patch));
}

export async function removeExpenseFileAction(input: { id: string; documentId: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id: idSchema, documentId: idSchema, reason: text(1000) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => expenses.removeFile(tx, actor, parsed.data.id, parsed.data.documentId, parsed.data.reason));
}

export async function previewExpenseAction(input: {
  id: string;
}): Promise<({ ok: true; preview: ExpensePreview }) | { ok: false; message: string }> {
  const parsed = z.object({ id: idSchema }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ preview: ExpensePreview }>(isMaker, async (tx, actor) => ({
    preview: await expenses.preview(tx, actor, parsed.data.id),
  }));
}

export async function submitExpenseAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: idSchema }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await expenses.act(tx, actor, parsed.data.id, "submit");
  });
}
