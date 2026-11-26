import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { SettingsError } from "./errors";

/** ช่วงวงเงินแบบปิดทั้งสองด้าน (ไม่เกิน max) ช่วงถัดไปเริ่มที่ max + 0.01 */
export type LimitRow = {
  minAmount: string;
  maxAmount: string | null;
  minTier: number;
  requiredApprovals: number;
};

export type Requirement = { minTier: number; requiredApprovals: number; limitVersionId: string };

type ParsedRow = { min: Decimal; max: Decimal | null; minTier: number; requiredApprovals: number };

const STEP = new Decimal("0.01");

function invalid(message: string): never {
  throw new SettingsError("LIMITS_INVALID", message);
}

function parseAmount(input: string): Decimal {
  try {
    return parseMoney(input);
  } catch (error) {
    if (error instanceof MoneyError) invalid(error.message);
    throw error;
  }
}

function parseRows(rows: LimitRow[]): ParsedRow[] {
  if (rows.length === 0) invalid("At least one limit row is required");

  const parsed = rows
    .map((row) => {
      if (!Number.isInteger(row.minTier) || row.minTier < 0) invalid("minTier must be an integer of at least 0");
      if (!Number.isInteger(row.requiredApprovals) || row.requiredApprovals < 1) {
        invalid("requiredApprovals must be an integer of at least 1");
      }
      return {
        min: parseAmount(row.minAmount),
        max: row.maxAmount === null ? null : parseAmount(row.maxAmount),
        minTier: row.minTier,
        requiredApprovals: row.requiredApprovals,
      };
    })
    .sort((a, b) => a.min.comparedTo(b.min));

  if (!parsed[0].min.isZero()) invalid("The first range must start at 0.00");

  parsed.forEach((row, index) => {
    const isLast = index === parsed.length - 1;
    if (isLast) {
      if (row.max !== null) invalid("The last range must have no upper bound");
      return;
    }
    if (row.max === null) invalid("Only the last range may have no upper bound");
    if (row.max.lt(row.min)) invalid("A range upper bound cannot be below its lower bound");
    if (!parsed[index + 1].min.equals(row.max.plus(STEP))) {
      invalid("Ranges must be contiguous: the next range starts 0.01 above the previous upper bound");
    }
  });

  return parsed;
}

const toStored = (row: ParsedRow) => ({
  minAmount: toDb(row.min),
  maxAmount: row.max === null ? null : toDb(row.max),
  minTier: row.minTier,
  requiredApprovals: row.requiredApprovals,
});

export async function replaceApprovalLimits(
  tx: Tx,
  by: Actor,
  rows: LimitRow[],
  reason: string,
): Promise<{ versionId: string }> {
  if (!can(by, "settings.manage")) {
    throw new SettingsError("FORBIDDEN", "Only a system administrator may change settings");
  }
  if (reason.trim().length === 0) {
    throw new SettingsError("REASON_REQUIRED", "A reason is required to change approval limits");
  }
  const parsed = parseRows(rows);

  const latest = await tx.approvalLimitVersion.findFirst({
    orderBy: { version: "desc" },
    include: { limits: { orderBy: { minAmount: "asc" } } },
  });

  const created = await tx.approvalLimitVersion.create({
    data: {
      version: (latest?.version ?? 0) + 1,
      createdAt: new Date(),
      createdBy: by.id,
      reason,
      limits: {
        create: parsed.map((row) => ({
          minAmount: toDb(row.min),
          maxAmount: row.max === null ? null : toDb(row.max),
          minTier: row.minTier,
          requiredApprovals: row.requiredApprovals,
        })),
      },
    },
    select: { id: true },
  });

  await record(tx, {
    actorId: by.id,
    entityType: "approval_limits",
    entityId: created.id,
    action: "replace",
    before: latest
      ? {
          versionId: latest.id,
          rows: latest.limits.map((limit) => ({
            minAmount: limit.minAmount.toFixed(2),
            maxAmount: limit.maxAmount === null ? null : limit.maxAmount.toFixed(2),
            minTier: limit.minTier,
            requiredApprovals: limit.requiredApprovals,
          })),
        }
      : null,
    after: { rows: parsed.map(toStored) },
    reason,
  });

  return { versionId: created.id };
}

export type CurrentLimits = {
  versionId: string;
  version: number;
  createdAt: Date;
  reason: string;
  rows: LimitRow[];
};

/** เวอร์ชันวงเงินล่าสุด (null เมื่อยังไม่เคยตั้ง) สำหรับแสดงและแก้ไขในหน้าตั้งค่า */
export async function currentApprovalLimits(tx: Tx): Promise<CurrentLimits | null> {
  const latest = await tx.approvalLimitVersion.findFirst({
    orderBy: { version: "desc" },
    include: { limits: { orderBy: { minAmount: "asc" } } },
  });
  if (!latest) return null;
  return {
    versionId: latest.id,
    version: latest.version,
    createdAt: latest.createdAt,
    reason: latest.reason,
    rows: latest.limits.map((limit) => ({
      minAmount: limit.minAmount.toFixed(2),
      maxAmount: limit.maxAmount === null ? null : limit.maxAmount.toFixed(2),
      minTier: limit.minTier,
      requiredApprovals: limit.requiredApprovals,
    })),
  };
}

/** เงื่อนไขอนุมัติของยอดนี้ ตามเวอร์ชันล่าสุดที่สร้างไม่เกินเวลา `at` */
export async function requirementFor(tx: Tx, amount: string, at: Date): Promise<Requirement> {
  const value = parseMoney(amount);

  const version = await tx.approvalLimitVersion.findFirst({
    where: { createdAt: { lte: at } },
    orderBy: { version: "desc" },
    include: { limits: true },
  });
  if (!version) {
    throw new SettingsError("NO_LIMITS", "No approval limits have been set");
  }

  const row = version.limits.find((limit) => {
    const min = new Decimal(limit.minAmount.toString());
    const max = limit.maxAmount === null ? null : new Decimal(limit.maxAmount.toString());
    return min.lte(value) && (max === null || value.lte(max));
  });
  if (!row) {
    throw new SettingsError("LIMITS_INVALID", `No limit range contains ${amount}`);
  }
  return { minTier: row.minTier, requiredApprovals: row.requiredApprovals, limitVersionId: version.id };
}
