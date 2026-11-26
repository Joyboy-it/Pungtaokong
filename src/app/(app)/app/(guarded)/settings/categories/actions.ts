"use server";

import { z } from "zod";
import { SettingsError, settings } from "@/modules/settings";
import type { CategoryKind } from "@/modules/settings";
import { INVALID_INPUT, runSettingsAction } from "../run-action";
import type { ActionResult } from "../run-action";
import { categoryErrorMessage } from "./labels";

const createSchema = z.object({
  kind: z.enum(["income", "expense"]),
  name: z.string().trim().min(1).max(200),
  parentId: z.uuid().nullable(),
  accountKey: z.string().min(1).max(100),
});
const deactivateSchema = z.object({ id: z.uuid(), reason: z.string().max(1000) });

function domainMessage(error: unknown): string | null {
  return error instanceof SettingsError ? categoryErrorMessage(error.code) : null;
}

export async function createCategoryAction(input: {
  kind: CategoryKind;
  name: string;
  parentId: string | null;
  accountKey: string;
}): Promise<ActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { kind, name, parentId, accountKey } = parsed.data;
  return runSettingsAction(
    "settings.manage",
    async (tx, actor) => {
      await settings.createCategory(tx, actor, { kind, name, parentId: parentId ?? undefined, accountKey });
    },
    domainMessage,
  );
}

export async function deactivateCategoryAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = deactivateSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runSettingsAction(
    "settings.manage",
    (tx, actor) => settings.deactivateCategory(tx, actor, parsed.data.id, parsed.data.reason),
    domainMessage,
  );
}
