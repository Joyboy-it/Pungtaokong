"use server";

import { z } from "zod";
import type { Status } from "@/modules/approval";
import { donation } from "@/modules/donations";
import { party } from "@/modules/parties";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { INVALID_INPUT, runAction } from "../../run-action";
import type { ActionResult } from "../../run-action";
import { canSeeIncome } from "../access";

const id = z.string().uuid();
const text = (max: number) => z.string().max(max);
const amount = z.string().max(40);
const reason = z.string().min(1).max(1000);
const isMaker = (actor: Actor) => can(actor, "record.create");
const canSave = (actor: Actor) => isMaker(actor) || can(actor, "treasury.manage");
const takesPart = (actor: Actor) => canSeeIncome(actor);

type Created = { ok: true; id: string } | { ok: false; message: string };
type Acted = { ok: true; status: Status } | { ok: false; message: string };

export async function createDonorAction(input: { name: string; phone?: string; address?: string; note?: string }): Promise<Created> {
  const parsed = z.object({ name: text(200), phone: text(50).optional(), address: text(500).optional(), note: text(1000).optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await donation.donors.create(tx, actor, parsed.data);
    return { id: created.id };
  });
}

export async function updateDonorAction(input: { id: string; name: string; phone?: string; address?: string; note?: string }): Promise<ActionResult> {
  const parsed = z.object({ id, name: text(200), phone: text(50).optional(), address: text(500).optional(), note: text(1000).optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: donorId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => donation.donors.update(tx, actor, donorId, patch));
}

export async function removeDonorAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => donation.donors.remove(tx, actor, parsed.data.id));
}

export async function searchDonorAction(input: { q: string }): Promise<{ ok: true; rows: { id: string; name: string }[] } | { ok: false; message: string }> {
  const parsed = z.object({ q: text(100) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ rows: { id: string; name: string }[] }>(isMaker, async (tx, actor) => {
    const { rows } = await party.list(tx, actor, { q: parsed.data.q, page: 1 });
    return { rows: rows.filter((row) => !row.anonymized).map(({ id: partyId, name }) => ({ id: partyId, name })) };
  });
}

export async function createDonationAction(): Promise<Created> {
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await donation.createDraft(tx, actor);
    return { id: created.id };
  });
}

const patch = {
  donorId: id.nullable().optional(),
  amount: amount.optional(),
  method: z.enum(["cash", "transfer"]).optional(),
  financialAccountId: id.nullable().optional(),
  note: text(1000).optional(),
};

export async function saveDonationAction(input: { id: string } & {
  donorId?: string | null;
  amount?: string;
  method?: "cash" | "transfer";
  financialAccountId?: string | null;
  note?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...patch }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: donationId, ...fields } = parsed.data;
  return runAction(canSave, (tx, actor) => donation.saveDraft(tx, actor, donationId, fields));
}

export async function actDonationAction(input: {
  id: string;
  action: "submit" | "review" | "sendBack" | "reject";
  reason?: string;
}): Promise<Acted> {
  const parsed = z.object({ id, action: z.enum(["submit", "review", "sendBack", "reject"]), reason: reason.optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, async (tx, actor) => {
    const result = await donation.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function requestDonationReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await donation.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}
