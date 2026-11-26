import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { requireManage } from "./accounts";
import { TreasuryError } from "./errors";

export type PurposeRow = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  /** ยอดเป็น null ถ้าผู้เรียกไม่มี report.view */
  balance: string | null;
  committed: string | null;
  available: string | null;
};

/** ยอดคงเหลือ ภาระผูกพันที่ยังไม่คืน และยอดที่ใช้ได้ของวัตถุประสงค์ */
export async function purposeFigures(
  tx: Tx,
  purposeId: string,
): Promise<{ balance: Decimal; committed: Decimal; available: Decimal }> {
  const balance = await ledger.balanceOf(tx, { purposeId });
  const sum = await tx.purposeCommitment.aggregate({
    _sum: { amount: true },
    where: { purposeId, releasedAt: null },
  });
  const committed = new Decimal(sum._sum.amount?.toString() ?? "0");
  return { balance, committed, available: balance.minus(committed) };
}

export async function createPurpose(
  tx: Tx,
  by: Actor,
  i: { name: string; description?: string },
): Promise<{ id: string }> {
  requireManage(by);
  const name = i.name.trim();
  if (name.length === 0) throw new TreasuryError("INVALID", "Purpose name is required");

  const duplicate = await tx.purpose.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicate) throw new TreasuryError("DUPLICATE_NAME", "A purpose with this name already exists");

  const description = i.description?.trim() || null;
  const created = await tx.purpose.create({ data: { name, description }, select: { id: true } });
  await record(tx, {
    actorId: by.id,
    entityType: "purpose",
    entityId: created.id,
    action: "create",
    after: { name, description },
  });
  return created;
}

export async function deactivatePurpose(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  requireManage(by);
  if (reason.trim().length === 0) {
    throw new TreasuryError("REASON_REQUIRED", "A reason is required to deactivate a purpose");
  }
  const purpose = await tx.purpose.findUnique({ where: { id } });
  if (!purpose) throw new TreasuryError("NOT_FOUND", `Purpose ${id} not found`);
  if (!purpose.active) throw new TreasuryError("INACTIVE", "This purpose is already inactive");

  const { balance, committed } = await purposeFigures(tx, id);
  if (!balance.isZero() || !committed.isZero()) {
    throw new TreasuryError("NOT_EMPTY", "A purpose with a balance or open commitments cannot be deactivated");
  }
  await tx.purpose.update({ where: { id }, data: { active: false } });
  await record(tx, {
    actorId: by.id,
    entityType: "purpose",
    entityId: id,
    action: "deactivate",
    before: { active: true },
    after: { active: false },
    reason,
  });
}

export async function listPurposes(tx: Tx, by: Actor, f: { activeOnly?: boolean } = {}): Promise<PurposeRow[]> {
  const rows = await tx.purpose.findMany({
    where: f.activeOnly ? { active: true } : undefined,
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
  const showAmounts = can(by, "report.view");
  return Promise.all(
    rows.map(async (row) => {
      const base = { id: row.id, name: row.name, description: row.description, active: row.active };
      if (!showAmounts) return { ...base, balance: null, committed: null, available: null };
      const figures = await purposeFigures(tx, row.id);
      return {
        ...base,
        balance: toDb(figures.balance),
        committed: toDb(figures.committed),
        available: toDb(figures.available),
      };
    }),
  );
}
