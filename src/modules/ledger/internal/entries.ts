import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { parseMoney, sumMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { LedgerError } from "./errors";

export type LedgerLine = {
  accountKey: string;
  debit?: string;
  credit?: string;
  financialAccountId?: string;
  purposeId?: string;
};

export type PostEntryInput = {
  sourceType: string;
  sourceId: string;
  /** วันที่ทางธุรกิจ รูปแบบ YYYY-MM-DD */
  occurredOn: string;
  memo?: string;
  lines: LedgerLine[];
};

type ParsedLine = LedgerLine & { debitAmount: Decimal; creditAmount: Decimal };

function parseLines(lines: LedgerLine[]): ParsedLine[] {
  if (lines.length < 2) {
    throw new LedgerError("LINE_INVALID", "An entry needs at least 2 lines");
  }
  return lines.map((line, index) => {
    const hasDebit = line.debit !== undefined;
    const hasCredit = line.credit !== undefined;
    if (hasDebit === hasCredit) {
      throw new LedgerError("LINE_INVALID", `Line ${index + 1} must have exactly one of debit or credit`);
    }
    let amount: Decimal;
    try {
      amount = parseMoney((hasDebit ? line.debit : line.credit) as string);
    } catch {
      throw new LedgerError("LINE_INVALID", `Line ${index + 1} has an invalid amount`);
    }
    if (amount.lte(0)) {
      throw new LedgerError("LINE_INVALID", `Line ${index + 1} amount must be greater than zero`);
    }
    return {
      ...line,
      debitAmount: hasDebit ? amount : new Decimal(0),
      creditAmount: hasCredit ? amount : new Decimal(0),
    };
  });
}

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

export async function postEntry(
  tx: Tx,
  input: PostEntryInput,
  actorId: string,
): Promise<{ entryId: string }> {
  const lines = parseLines(input.lines);

  const totalDebit = sumMoney(lines.map((line) => line.debitAmount));
  const totalCredit = sumMoney(lines.map((line) => line.creditAmount));
  if (!totalDebit.equals(totalCredit)) {
    throw new LedgerError(
      "UNBALANCED",
      `Debit ${toDb(totalDebit)} does not equal credit ${toDb(totalCredit)}`,
    );
  }

  const keys = [...new Set(lines.map((line) => line.accountKey))];
  const accounts = await tx.account.findMany({ where: { key: { in: keys } } });
  const byKey = new Map(accounts.map((account) => [account.key, account]));
  for (const key of keys) {
    const account = byKey.get(key);
    if (!account) throw new LedgerError("ACCOUNT_NOT_FOUND", `Account ${key} not found`);
    if (!account.active) throw new LedgerError("ACCOUNT_INACTIVE", `Account ${key} is inactive`);
  }

  const entry = await tx.journalEntry.create({
    data: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      occurredOn: toDate(input.occurredOn),
      memo: input.memo,
      createdBy: actorId,
      lines: {
        create: lines.map((line) => ({
          accountId: (byKey.get(line.accountKey) as { id: string }).id,
          debit: toDb(line.debitAmount),
          credit: toDb(line.creditAmount),
          financialAccountId: line.financialAccountId,
          purposeId: line.purposeId,
        })),
      },
    },
    select: { id: true },
  });

  await record(tx, {
    actorId,
    entityType: "journal_entry",
    entityId: entry.id,
    action: "post",
    after: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      occurredOn: input.occurredOn,
      total: toDb(totalDebit),
    },
  });

  return { entryId: entry.id };
}

export async function reverseEntry(
  tx: Tx,
  r: { entryId: string; occurredOn: string; reason: string; actorId: string },
): Promise<{ entryId: string }> {
  if (r.reason.trim().length === 0) {
    throw new LedgerError("REASON_REQUIRED", "A reason is required to reverse an entry");
  }
  const original = await tx.journalEntry.findUnique({
    where: { id: r.entryId },
    include: { lines: true },
  });
  if (!original) {
    throw new LedgerError("NOT_FOUND", `Journal entry ${r.entryId} not found`);
  }
  if (original.reversesId !== null) {
    throw new LedgerError("CANNOT_REVERSE_REVERSAL", "A reversal entry cannot be reversed");
  }
  const existing = await tx.journalEntry.findFirst({
    where: { reversesId: original.id },
    select: { id: true },
  });
  if (existing) {
    throw new LedgerError("ALREADY_REVERSED", `Journal entry ${r.entryId} is already reversed`);
  }

  const reversal = await tx.journalEntry.create({
    data: {
      sourceType: "reversal",
      sourceId: original.id,
      occurredOn: toDate(r.occurredOn),
      memo: r.reason,
      reversesId: original.id,
      createdBy: r.actorId,
      lines: {
        create: original.lines.map((line) => ({
          accountId: line.accountId,
          debit: line.credit,
          credit: line.debit,
          financialAccountId: line.financialAccountId,
          purposeId: line.purposeId,
        })),
      },
    },
    select: { id: true },
  });

  await record(tx, {
    actorId: r.actorId,
    entityType: "journal_entry",
    entityId: reversal.id,
    action: "reverse",
    after: { reverses: original.id, occurredOn: r.occurredOn },
    reason: r.reason,
  });

  return { entryId: reversal.id };
}
