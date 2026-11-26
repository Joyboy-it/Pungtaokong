import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { LedgerError } from "./errors";

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";

export async function createAccount(
  tx: Tx,
  a: { key: string; code: string; name: string; type: AccountType },
  actorId: string,
): Promise<{ id: string }> {
  const created = await tx.account.create({
    data: { key: a.key, code: a.code, name: a.name, type: a.type },
    select: { id: true },
  });
  await record(tx, {
    actorId,
    entityType: "account",
    entityId: created.id,
    action: "create",
    after: { key: a.key, code: a.code, name: a.name, type: a.type },
  });
  return created;
}

export type AccountInfo = { id: string; key: string; type: AccountType; active: boolean };

export async function findAccount(tx: Tx, key: string): Promise<AccountInfo | null> {
  const account = await tx.account.findUnique({ where: { key } });
  if (!account) return null;
  return { id: account.id, key: account.key, type: account.type as AccountType, active: account.active };
}

export type AccountSummary = {
  id: string;
  key: string;
  code: string;
  name: string;
  type: AccountType;
  active: boolean;
};

export async function listAccounts(
  tx: Tx,
  f: { type?: AccountType; activeOnly?: boolean } = {},
): Promise<AccountSummary[]> {
  const rows = await tx.account.findMany({
    where: { ...(f.type ? { type: f.type } : {}), ...(f.activeOnly ? { active: true } : {}) },
    orderBy: { code: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    code: row.code,
    name: row.name,
    type: row.type as AccountType,
    active: row.active,
  }));
}

export async function deactivateAccount(
  tx: Tx,
  key: string,
  actorId: string,
  reason: string,
): Promise<void> {
  if (reason.trim().length === 0) {
    throw new LedgerError("REASON_REQUIRED", "A reason is required to deactivate an account");
  }
  const account = await tx.account.findUnique({ where: { key } });
  if (!account) {
    throw new LedgerError("ACCOUNT_NOT_FOUND", `Account ${key} not found`);
  }
  await tx.account.update({ where: { key }, data: { active: false } });
  await record(tx, {
    actorId,
    entityType: "account",
    entityId: account.id,
    action: "deactivate",
    before: { active: account.active },
    after: { active: false },
    reason,
  });
}
