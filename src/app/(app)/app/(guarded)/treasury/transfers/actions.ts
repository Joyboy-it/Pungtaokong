"use server";

import { z } from "zod";
import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { INVALID_INPUT, runAction } from "../../run-action";
import type { ActionResult } from "../../run-action";

const idSchema = z.string().uuid();
const createSchema = z.object({
  fromAccountId: idSchema,
  toAccountId: idSchema,
});
const saveSchema = z.object({
  id: idSchema,
  fromAccountId: idSchema.optional(),
  toAccountId: idSchema.optional(),
  amount: z.string().max(40).optional(),
  transferredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  note: z.string().max(500).nullable().optional(),
});
const actSchema = z.object({
  id: idSchema,
  action: z.enum(["submit", "review", "sendBack", "reject", "cancel"]),
  reason: z.string().max(1000).optional(),
});
const reverseSchema = z.object({ id: idSchema, reason: z.string().max(1000) });
const removeProofSchema = z.object({ id: idSchema, docId: idSchema, reason: z.string().max(1000) });

const isMaker = (actor: Actor) => can(actor, "record.create");
const takesPart = (actor: Actor) => can(actor, "record.create") || can(actor, "record.review");

export async function createTransferDraftAction(input: {
  fromAccountId: string;
  toAccountId: string;
}): Promise<({ ok: true; id: string }) | { ok: false; message: string }> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => treasury.transfers.createDraft(tx, actor, parsed.data));
}

export async function saveTransferDraftAction(input: {
  id: string;
  fromAccountId?: string;
  toAccountId?: string;
  amount?: string;
  transferredOn?: string;
  note?: string | null;
}): Promise<ActionResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => treasury.transfers.saveDraft(tx, actor, id, patch));
}

export async function actOnTransferAction(input: {
  id: string;
  action: "submit" | "review" | "sendBack" | "reject" | "cancel";
  reason?: string;
}): Promise<({ ok: true; status: Status; docNumber?: string }) | { ok: false; message: string }> {
  const parsed = actSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status; docNumber?: string }>(takesPart, (tx, actor) =>
    treasury.transfers.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason }),
  );
}

export async function requestTransferReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = reverseSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await treasury.transfers.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}

export async function removeTransferProofAction(input: {
  id: string;
  docId: string;
  reason: string;
}): Promise<ActionResult> {
  const parsed = removeProofSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) =>
    treasury.transfers.removeProof(tx, actor, parsed.data.id, parsed.data.docId, parsed.data.reason),
  );
}
