"use server";

import { z } from "zod";
import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { members } from "@/modules/members";
import { INVALID_INPUT, runAction } from "../run-action";
import type { ActionResult } from "../run-action";
import { canSeeIncome } from "../auction/access";

const id = z.string().uuid();
const text = (max: number) => z.string().max(max);
const isMaker = (actor: Actor) => can(actor, "record.create");
const canSave = (actor: Actor) => isMaker(actor) || can(actor, "treasury.manage");

type Created = { ok: true; id: string } | { ok: false; message: string };
type SavedSale = { ok: true; memberId: string | null } | { ok: false; message: string };
type Acted = { ok: true; status: Status } | { ok: false; message: string };

type Locked = { ok: true; locked: number; skipped: number } | { ok: false; message: string };

export async function lockNumbersAction(input: { from: number; to?: number; note?: string }): Promise<Locked> {
  const parsed = z
    .object({ from: z.number().int(), to: z.number().int().optional(), note: text(500).optional() })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ locked: number; skipped: number }>(
    (actor) => can(actor, "treasury.manage"),
    (tx, actor) => members.codes.lockNumbers(tx, actor, parsed.data),
  );
}

export async function saveMeaningAction(input: { code: string; shortText: string; longText: string }): Promise<ActionResult> {
  const parsed = z.object({ code: text(20), shortText: text(80), longText: text(1000) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(
    (actor) => can(actor, "treasury.manage"),
    (tx, actor) => members.codes.saveMeaning(tx, actor, parsed.data),
  );
}

export async function clearMeaningAction(input: { code: string }): Promise<ActionResult> {
  const parsed = z.object({ code: text(20) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(
    (actor) => can(actor, "treasury.manage"),
    (tx, actor) => members.codes.clearMeaning(tx, actor, parsed.data.code),
  );
}

export async function setCodeLockedAction(input: { id: string; locked: boolean; note?: string }): Promise<ActionResult> {
  const parsed = z.object({ id, locked: z.boolean(), note: text(500).optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: codeId, ...rest } = parsed.data;
  return runAction((actor) => can(actor, "treasury.manage"), (tx, actor) => members.codes.setLocked(tx, actor, codeId, rest));
}

export async function createSaleAction(): Promise<Created> {
  return runAction<{ id: string }>(isMaker, async (tx, actor) => ({ id: (await members.sales.createDraft(tx, actor)).id }));
}

export async function saveSaleAction(input: {
  id: string;
  memberId?: string | null;
  member?: { name: string; phone?: string; note?: string };
  code?: string | null;
  amount?: string;
  method?: "cash" | "transfer";
  financialAccountId?: string | null;
  fromAuction?: boolean;
  note?: string;
}): Promise<SavedSale> {
  const parsed = z
    .object({
      id,
      memberId: id.nullable().optional(),
      member: z.object({ name: text(200), phone: text(50).optional(), note: text(1000).optional() }).optional(),
      code: text(20).nullable().optional(),
      amount: text(40).optional(),
      method: z.enum(["cash", "transfer"]).optional(),
      financialAccountId: id.nullable().optional(),
      fromAuction: z.boolean().optional(),
      note: text(1000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: saleId, ...fields } = parsed.data;
  return runAction<{ memberId: string | null }>(canSave, (tx, actor) => members.sales.saveDraft(tx, actor, saleId, fields));
}

export async function actSaleAction(input: { id: string; action: "submit" | "review" | "sendBack" | "reject"; reason?: string }): Promise<Acted> {
  const parsed = z
    .object({ id, action: z.enum(["submit", "review", "sendBack", "reject"]), reason: z.string().min(1).max(1000).optional() })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(canSeeIncome, async (tx, actor) => {
    const result = await members.sales.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function requestSaleReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason: z.string().min(1).max(1000) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await members.sales.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}
