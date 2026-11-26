"use server";

import { z } from "zod";
import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { INVALID_INPUT, runAction } from "../../run-action";
import type { ActionResult } from "../../run-action";

const idSchema = z.string().uuid();
const lineSchema = z.object({ purposeId: idSchema.nullable(), amount: z.string().max(40) });
const saveSchema = z.object({
  id: idSchema,
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lines: z.array(lineSchema).max(200).optional(),
});
const actSchema = z.object({
  id: idSchema,
  action: z.enum(["submit", "review", "approve", "sendBack", "reject", "cancel", "post"]),
  reason: z.string().max(1000).optional(),
});
const reverseSchema = z.object({ id: idSchema, reason: z.string().max(1000) });

const isMaker = (actor: Actor) => can(actor, "record.create");
/** ผู้ที่ทำขั้นตอนใดขั้นตอนหนึ่งของยอดยกมาได้ (ขั้นละเอียดและการแยกหน้าที่ตัดสินที่โมดูล) */
const takesPart = (actor: Actor) =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post");

export async function createOpeningDraftAction(input: {
  financialAccountId: string;
}): Promise<({ ok: true; id: string }) | { ok: false; message: string }> {
  const parsed = z.object({ financialAccountId: idSchema }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => treasury.openingBalances.createDraft(tx, actor, parsed.data));
}

export async function saveOpeningDraftAction(input: {
  id: string;
  asOf?: string;
  lines?: { purposeId: string | null; amount: string }[];
}): Promise<ActionResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => treasury.openingBalances.saveDraft(tx, actor, id, patch));
}

export async function actOnOpeningAction(input: {
  id: string;
  action: "submit" | "review" | "approve" | "sendBack" | "reject" | "cancel" | "post";
  reason?: string;
}): Promise<({ ok: true; status: Status }) | { ok: false; message: string }> {
  const parsed = actSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, (tx, actor) =>
    treasury.openingBalances.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason }),
  );
}

export async function requestOpeningReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = reverseSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await treasury.openingBalances.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}
