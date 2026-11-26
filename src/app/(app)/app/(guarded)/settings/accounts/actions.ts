"use server";

import { z } from "zod";
import { LedgerError, ledger } from "@/modules/ledger";
import type { AccountType } from "@/modules/ledger";
import { INVALID_INPUT, runSettingsAction } from "../run-action";
import type { ActionResult } from "../run-action";
import { ACCOUNT_CODE_PATTERN, DUPLICATE_CODE_MESSAGE, accountErrorMessage } from "./labels";

const createSchema = z.object({
  code: z.string().trim().regex(ACCOUNT_CODE_PATTERN),
  name: z.string().trim().min(1).max(200),
  type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
});
const deactivateSchema = z.object({ key: z.string().min(1).max(100), reason: z.string().max(1000) });

function domainMessage(error: unknown): string | null {
  if (error instanceof LedgerError) return accountErrorMessage(error.code);
  // รหัสหรือ key ซ้ำที่หลุดจากการตรวจล่วงหน้า (ส่งซ้ำพร้อมกัน)
  if (typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002") {
    return DUPLICATE_CODE_MESSAGE;
  }
  return null;
}

export async function createAccountAction(input: {
  code: string;
  name: string;
  type: AccountType;
}): Promise<ActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { code, name, type } = parsed.data;
  return runSettingsAction(
    "chart.manage",
    async (tx, actor) => {
      const existing = await ledger.listAccounts(tx);
      if (existing.some((account) => account.code === code)) return { ok: false, message: DUPLICATE_CODE_MESSAGE };
      // key เป็นรหัสคงที่ที่โค้ดอ้างถึง บัญชีที่สร้างจากหน้าจอใช้ ACC_<รหัส> (ผู้ใช้ไม่ตั้งเอง)
      await ledger.createAccount(tx, { key: `ACC_${code}`, code, name, type }, actor.id);
    },
    domainMessage,
  );
}

export async function deactivateAccountAction(input: { key: string; reason: string }): Promise<ActionResult> {
  const parsed = deactivateSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runSettingsAction(
    "chart.manage",
    (tx, actor) => ledger.deactivateAccount(tx, parsed.data.key, actor.id, parsed.data.reason),
    domainMessage,
  );
}
