import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { TreasuryError } from "./errors";
import { activeOpeningAsOf } from "./opening";

export type FinancialAccountType = "cash" | "bank";

export type FinancialAccountRow = {
  id: string;
  name: string;
  type: FinancialAccountType;
  bankName: string | null;
  /** เต็มเฉพาะผู้มีสิทธิ์ account.view_full_number คนอื่นเห็นเฉพาะ 4 หลักท้าย */
  accountNumber: string | null;
  active: boolean;
  /** null ถ้าผู้เรียกไม่มี report.view */
  balance: string | null;
};

export type FinancialAccountInfo = {
  id: string;
  name: string;
  type: FinancialAccountType;
  active: boolean;
  ledgerKey: "CASH" | "BANK";
  /** วันที่ของยอดยกมาที่ Post แล้วและยังไม่ถูกกลับรายการ (YYYY-MM-DD) ไม่มี = null */
  openingAsOf: string | null;
};

const LEDGER_KEY: Record<FinancialAccountType, "CASH" | "BANK"> = { cash: "CASH", bank: "BANK" };

export function requireManage(by: Actor): void {
  if (!can(by, "treasury.manage")) {
    throw new TreasuryError("FORBIDDEN", "Only a finance administrator may manage financial accounts and purposes");
  }
}

function maskNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : "••••";
}

/** ยอดของบัญชีเงินนับเฉพาะบรรทัดของบัญชี CASH/BANK ตามประเภท */
export async function accountBalance(tx: Tx, id: string, type: FinancialAccountType): Promise<string> {
  return toDb(await ledger.balanceOf(tx, { accountKey: LEDGER_KEY[type], financialAccountId: id }));
}

export async function createFinancialAccount(
  tx: Tx,
  by: Actor,
  i: { name: string; type: FinancialAccountType; bankName?: string; accountNumber?: string },
): Promise<{ id: string }> {
  requireManage(by);

  const name = i.name.trim();
  if (name.length === 0) throw new TreasuryError("INVALID", "Account name is required");
  if (i.type !== "cash" && i.type !== "bank") throw new TreasuryError("INVALID", "Unknown account type");
  const bankName = i.bankName?.trim() ?? "";
  if (i.type === "bank" && bankName.length === 0) {
    throw new TreasuryError("INVALID", "A bank account needs a bank name");
  }

  const duplicate = await tx.financialAccount.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicate) throw new TreasuryError("DUPLICATE_NAME", "A financial account with this name already exists");

  const created = await tx.financialAccount.create({
    data: {
      name,
      type: i.type,
      bankName: i.type === "bank" ? bankName : null,
      accountNumber: i.type === "bank" ? (i.accountNumber?.trim() || null) : null,
    },
    select: { id: true },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "financial_account",
    entityId: created.id,
    action: "create",
    after: { name, type: i.type, bankName: i.type === "bank" ? bankName : null },
  });
  return created;
}

export async function deactivateFinancialAccount(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  requireManage(by);
  if (reason.trim().length === 0) {
    throw new TreasuryError("REASON_REQUIRED", "A reason is required to deactivate a financial account");
  }
  const account = await tx.financialAccount.findUnique({ where: { id } });
  if (!account) throw new TreasuryError("NOT_FOUND", `Financial account ${id} not found`);
  if (!account.active) throw new TreasuryError("INACTIVE", "This financial account is already inactive");

  const balance = await accountBalance(tx, id, account.type as FinancialAccountType);
  if (balance !== "0.00") {
    throw new TreasuryError("NOT_EMPTY", "A financial account with a balance cannot be deactivated");
  }
  await tx.financialAccount.update({ where: { id }, data: { active: false } });
  await record(tx, {
    actorId: by.id,
    entityType: "financial_account",
    entityId: id,
    action: "deactivate",
    before: { active: true },
    after: { active: false },
    reason,
  });
}

export async function listFinancialAccounts(
  tx: Tx,
  by: Actor,
  f: { activeOnly?: boolean } = {},
): Promise<FinancialAccountRow[]> {
  const rows = await tx.financialAccount.findMany({
    where: f.activeOnly ? { active: true } : undefined,
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
  const showBalance = can(by, "report.view");
  const showFullNumber = can(by, "account.view_full_number");
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      name: row.name,
      type: row.type as FinancialAccountType,
      bankName: row.bankName,
      accountNumber: row.accountNumber === null ? null : showFullNumber ? row.accountNumber : maskNumber(row.accountNumber),
      active: row.active,
      balance: showBalance ? await accountBalance(tx, row.id, row.type as FinancialAccountType) : null,
    })),
  );
}

export async function getFinancialAccount(tx: Tx, id: string): Promise<FinancialAccountInfo | null> {
  const row = await tx.financialAccount.findUnique({ where: { id } });
  if (!row) return null;
  const type = row.type as FinancialAccountType;
  return {
    id: row.id,
    name: row.name,
    type,
    active: row.active,
    ledgerKey: LEDGER_KEY[type],
    openingAsOf: await activeOpeningAsOf(tx, row.id),
  };
}
