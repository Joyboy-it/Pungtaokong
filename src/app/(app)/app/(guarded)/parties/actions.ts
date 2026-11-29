"use server";

import { z } from "zod";
import { party } from "@/modules/parties";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { INVALID_INPUT, runAction } from "../run-action";
import type { ActionResult } from "../run-action";

const id = z.string().uuid();
const text = (max: number) => z.string().max(max);
const kind = z.enum(["person", "company"]);
const isMaker = (actor: Actor) => can(actor, "record.create");

type Created = { ok: true; id: string } | { ok: false; message: string };

const fields = {
  kind,
  name: text(200),
  phone: text(50).optional(),
  address: text(500).optional(),
  note: text(1000).optional(),
};

export async function createPartyAction(input: {
  kind: "person" | "company";
  name: string;
  phone?: string;
  address?: string;
  note?: string;
}): Promise<Created> {
  const parsed = z.object(fields).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await party.create(tx, actor, parsed.data);
    return { id: created.id };
  });
}

export async function updatePartyAction(input: {
  id: string;
  kind?: "person" | "company";
  name?: string;
  phone?: string;
  address?: string;
  note?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...fields }).partial({ kind: true, name: true }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: partyId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => party.update(tx, actor, partyId, patch));
}

export async function removePartyAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => party.remove(tx, actor, parsed.data.id));
}

export async function anonymizePartyAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason: z.string().max(1000) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction((actor) => can(actor, "treasury.manage"), (tx, actor) => party.anonymize(tx, actor, parsed.data.id, parsed.data.reason));
}
