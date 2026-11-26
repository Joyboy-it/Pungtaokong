import type Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, formatThb, parseMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { TreasuryError } from "./errors";
import { purposeFigures } from "./purposes";

function positiveAmount(value: string): Decimal {
  let amount: Decimal;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new TreasuryError("INVALID", "Invalid amount");
    throw error;
  }
  if (amount.lte(0)) throw new TreasuryError("INVALID", "Amount must be greater than zero");
  return amount;
}

/** ล็อกแถววัตถุประสงค์จนจบ transaction เพื่อให้คนที่ตรวจยอดคงเหลือพร้อมกันต้องต่อคิว */
async function lockPurpose(tx: Tx, purposeId: string): Promise<{ active: boolean }> {
  const rows = await tx.$queryRaw<{ active: boolean }[]>`
    SELECT active FROM purposes WHERE id = ${purposeId}::uuid FOR UPDATE`;
  const row = rows[0];
  if (!row) throw new TreasuryError("NOT_FOUND", `Purpose ${purposeId} not found`);
  return row;
}

function insufficient(available: Decimal, amount: Decimal): TreasuryError {
  return new TreasuryError(
    "PURPOSE_INSUFFICIENT",
    `Purpose has ${formatThb(available)} available but ${formatThb(amount)} is needed`,
  );
}

/** กันเงินของวัตถุประสงค์ให้รายการหนึ่ง (ตอนอนุมัติขั้นสุดท้าย) */
export async function commit(
  tx: Tx,
  c: { purposeId: string; sourceType: string; sourceId: string; amount: string; actorId: string },
): Promise<void> {
  const amount = positiveAmount(c.amount);
  const purpose = await lockPurpose(tx, c.purposeId);
  if (!purpose.active) throw new TreasuryError("INACTIVE", "This purpose is inactive");

  const existing = await tx.purposeCommitment.findUnique({
    where: { sourceType_sourceId: { sourceType: c.sourceType, sourceId: c.sourceId } },
    select: { id: true },
  });
  if (existing) throw new TreasuryError("ALREADY_COMMITTED", "This record already has a commitment");

  const { available } = await purposeFigures(tx, c.purposeId);
  if (available.lt(amount)) throw insufficient(available, amount);

  const created = await tx.purposeCommitment.create({
    data: {
      purposeId: c.purposeId,
      sourceType: c.sourceType,
      sourceId: c.sourceId,
      amount: toDb(amount),
      createdBy: c.actorId,
    },
    select: { id: true },
  });
  await record(tx, {
    actorId: c.actorId,
    entityType: "purpose_commitment",
    entityId: created.id,
    action: "commit",
    after: { purposeId: c.purposeId, sourceType: c.sourceType, sourceId: c.sourceId, amount: toDb(amount) },
  });
}

/** คืนภาระผูกพันของรายการ (ไม่มีภาระผูกพันที่ยังค้าง = ไม่ทำอะไร) */
export async function release(tx: Tx, sourceType: string, sourceId: string, actorId: string): Promise<void> {
  const open = await tx.purposeCommitment.findFirst({
    where: { sourceType, sourceId, releasedAt: null },
  });
  if (!open) return;
  await lockPurpose(tx, open.purposeId);
  await tx.purposeCommitment.update({ where: { id: open.id }, data: { releasedAt: new Date() } });
  await record(tx, {
    actorId,
    entityType: "purpose_commitment",
    entityId: open.id,
    action: "release",
    after: { purposeId: open.purposeId, sourceType, sourceId, amount: open.amount.toFixed(2) },
  });
}

/** ตรวจว่ายอดที่ใช้ได้ของวัตถุประสงค์พอจ่าย (ใช้ตอนจ่าย หลังคืนภาระผูกพันของรายการตัวเอง) */
export async function assertCovers(tx: Tx, purposeId: string, amountText: string): Promise<void> {
  const amount = positiveAmount(amountText);
  await lockPurpose(tx, purposeId);
  const { available } = await purposeFigures(tx, purposeId);
  if (available.lt(amount)) throw insufficient(available, amount);
}
