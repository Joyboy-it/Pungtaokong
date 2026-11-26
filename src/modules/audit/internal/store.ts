import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";

export type AuditEvent = {
  actorId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  ip?: string;
  userAgent?: string;
  approvalCaseId?: string;
};

export type AuditRow = {
  id: string;
  actorId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  approvalCaseId: string | null;
  at: Date;
};

export type AuditFilter = {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
};

const toJson = (value: unknown): Prisma.InputJsonValue | undefined =>
  value === undefined ? undefined : (value as Prisma.InputJsonValue);

export async function record(tx: Tx, event: AuditEvent): Promise<{ id: string }> {
  const row = await tx.auditLog.create({
    data: {
      actorId: event.actorId ?? null,
      entityType: event.entityType,
      entityId: event.entityId,
      action: event.action,
      before: toJson(event.before),
      after: toJson(event.after),
      reason: event.reason,
      ip: event.ip,
      userAgent: event.userAgent,
      approvalCaseId: event.approvalCaseId,
    },
    select: { id: true },
  });
  return row;
}

export async function list(tx: Tx, filter: AuditFilter): Promise<AuditRow[]> {
  const rows = await tx.auditLog.findMany({
    where: {
      entityType: filter.entityType,
      entityId: filter.entityId,
      actorId: filter.actorId,
      at: filter.from || filter.to ? { gte: filter.from, lte: filter.to } : undefined,
    },
    orderBy: { at: "asc" },
    take: filter.limit ?? 100,
  });
  return rows.map((row) => ({
    id: row.id,
    actorId: row.actorId,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    before: row.before,
    after: row.after,
    reason: row.reason,
    ip: row.ip,
    userAgent: row.userAgent,
    approvalCaseId: row.approvalCaseId,
    at: row.at,
  }));
}
