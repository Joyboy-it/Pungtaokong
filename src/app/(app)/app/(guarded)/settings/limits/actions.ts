"use server";

import { z } from "zod";
import { SettingsError, settings } from "@/modules/settings";
import { INVALID_INPUT, runSettingsAction } from "../run-action";
import type { ActionResult } from "../run-action";
import { limitsErrorMessage } from "./labels";
import { buildLimitRows } from "./limits-form";
import type { LimitInput } from "./limits-form";

const saveSchema = z.object({
  rows: z
    .array(z.object({ maxAmount: z.string().max(40), minTier: z.string().max(10), requiredApprovals: z.string().max(10) }))
    .min(1)
    .max(50),
  reason: z.string().max(1000),
});

function domainMessage(error: unknown): string | null {
  return error instanceof SettingsError ? limitsErrorMessage(error.code) : null;
}

export async function saveLimitsAction(input: { rows: LimitInput[]; reason: string }): Promise<ActionResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;

  // ตรวจซ้ำฝั่งเซิร์ฟเวอร์ ไม่เชื่อค่าที่คำนวณจากเบราว์เซอร์
  const built = buildLimitRows(parsed.data.rows);
  if (!built.ok) return { ok: false, message: `ช่วงที่ ${built.index + 1}: ${built.message}` };

  return runSettingsAction(
    "settings.manage",
    async (tx, actor) => {
      await settings.replaceApprovalLimits(tx, actor, built.rows, parsed.data.reason);
    },
    domainMessage,
  );
}
