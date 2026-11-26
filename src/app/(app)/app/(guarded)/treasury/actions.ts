"use server";

import { z } from "zod";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { INVALID_INPUT, runAction } from "../run-action";
import type { ActionResult } from "../run-action";

const reasonSchema = z.string().max(1000);
const idSchema = z.string().uuid();

const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(["cash", "bank"]),
  bankName: z.string().trim().max(200).optional(),
  accountNumber: z.string().trim().max(50).optional(),
});
const createPurposeSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
});
const deactivateSchema = z.object({ id: idSchema, reason: reasonSchema });

const canManage = (actor: Parameters<typeof can>[0]) => can(actor, "treasury.manage");

export async function createFinancialAccountAction(input: {
  name: string;
  type: "cash" | "bank";
  bankName?: string;
  accountNumber?: string;
}): Promise<ActionResult> {
  const parsed = createAccountSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(canManage, async (tx, actor) => {
    await treasury.createFinancialAccount(tx, actor, parsed.data);
  });
}

export async function deactivateFinancialAccountAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = deactivateSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(canManage, (tx, actor) => treasury.deactivateFinancialAccount(tx, actor, parsed.data.id, parsed.data.reason));
}

export async function createPurposeAction(input: { name: string; description?: string }): Promise<ActionResult> {
  const parsed = createPurposeSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(canManage, async (tx, actor) => {
    await treasury.createPurpose(tx, actor, parsed.data);
  });
}

export async function deactivatePurposeAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = deactivateSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(canManage, (tx, actor) => treasury.deactivatePurpose(tx, actor, parsed.data.id, parsed.data.reason));
}
