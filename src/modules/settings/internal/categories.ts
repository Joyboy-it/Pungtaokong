import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import type { AccountType } from "@/modules/ledger";
import { SettingsError } from "./errors";

export type CategoryKind = "income" | "expense";

export type Category = {
  id: string;
  kind: CategoryKind;
  name: string;
  parentId: string | null;
  accountId: string;
  active: boolean;
};

const ACCOUNT_TYPE_BY_KIND: Record<CategoryKind, AccountType> = { income: "revenue", expense: "expense" };

function requireManage(by: Actor): void {
  if (!can(by, "settings.manage")) {
    throw new SettingsError("FORBIDDEN", "Only a system administrator may change settings");
  }
}

export async function createCategory(
  tx: Tx,
  by: Actor,
  c: { kind: CategoryKind; name: string; parentId?: string; accountKey: string },
): Promise<{ id: string }> {
  requireManage(by);

  const account = await ledger.findAccount(tx, c.accountKey);
  if (!account) {
    throw new SettingsError("ACCOUNT_NOT_FOUND", `Account ${c.accountKey} not found`);
  }
  if (account.type !== ACCOUNT_TYPE_BY_KIND[c.kind]) {
    throw new SettingsError(
      "ACCOUNT_TYPE_MISMATCH",
      `A ${c.kind} category must use a ${ACCOUNT_TYPE_BY_KIND[c.kind]} account`,
    );
  }
  if (!account.active) {
    throw new SettingsError("ACCOUNT_INACTIVE", `Account ${c.accountKey} is inactive`);
  }

  if (c.parentId !== undefined) {
    const parent = await tx.category.findUnique({ where: { id: c.parentId } });
    if (!parent) {
      throw new SettingsError("CATEGORY_NOT_FOUND", `Category ${c.parentId} not found`);
    }
    if (parent.kind !== c.kind) {
      throw new SettingsError("KIND_MISMATCH", "A category must have the same kind as its parent");
    }
    if (parent.parentId !== null) {
      throw new SettingsError("DEPTH_EXCEEDED", "Categories can be nested two levels deep at most");
    }
  }

  const sameName = await tx.category.findFirst({
    where: {
      kind: c.kind,
      parentId: c.parentId ?? null,
      active: true,
      name: { equals: c.name.trim(), mode: "insensitive" },
    },
    select: { id: true },
  });
  if (sameName) {
    throw new SettingsError("DUPLICATE_NAME", "An active category with this name already exists here");
  }

  const created = await tx.category.create({
    data: { kind: c.kind, name: c.name, parentId: c.parentId ?? null, accountId: account.id },
    select: { id: true },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "category",
    entityId: created.id,
    action: "create",
    after: { kind: c.kind, name: c.name, parentId: c.parentId ?? null, accountKey: c.accountKey },
  });
  return created;
}

export async function deactivateCategory(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  requireManage(by);
  if (reason.trim().length === 0) {
    throw new SettingsError("REASON_REQUIRED", "A reason is required to deactivate a category");
  }
  const category = await tx.category.findUnique({ where: { id } });
  if (!category) {
    throw new SettingsError("CATEGORY_NOT_FOUND", `Category ${id} not found`);
  }
  await tx.category.update({ where: { id }, data: { active: false } });
  await record(tx, {
    actorId: by.id,
    entityType: "category",
    entityId: id,
    action: "deactivate",
    before: { active: category.active },
    after: { active: false },
    reason,
  });
}

export async function listCategories(
  tx: Tx,
  f: { kind: CategoryKind; activeOnly?: boolean },
): Promise<Category[]> {
  const rows = await tx.category.findMany({
    where: { kind: f.kind, ...(f.activeOnly ? { active: true } : {}) },
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as CategoryKind,
    name: row.name,
    parentId: row.parentId,
    accountId: row.accountId,
    active: row.active,
  }));
}
