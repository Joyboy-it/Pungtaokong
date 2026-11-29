import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { PartyError, party } from "@/modules/parties";
import { AuctionError } from "./errors";
import type { BidderInput, BidderKind, BidderRow } from "./types";

function lift(error: unknown): never {
  if (error instanceof PartyError) {
    throw new AuctionError((error.code === "PARTY_IN_USE" ? "INVALID" : error.code) as AuctionError["code"], error.message, error.fields);
  }
  throw error;
}

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    lift(error);
  }
}

function toBidder(row: { id: string; code: string; kind: BidderKind; name: string; phone: string | null; anonymized: boolean; createdAt: Date }): BidderRow {
  return { id: row.id, code: row.code, kind: row.kind, name: row.name, phone: row.phone, anonymized: row.anonymized, createdAt: row.createdAt };
}

/** ผู้ประมูลคือบุคคลภายนอก ฟังก์ชันนี้เหลือไว้ให้ผู้เรียกเดิม */
export async function create(tx: Tx, by: Actor, i: BidderInput): Promise<{ id: string; code: string }> {
  return run(() => party.create(tx, by, i));
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<BidderInput>): Promise<void> {
  return run(() => party.update(tx, by, id, patch));
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<BidderRow> {
  return toBidder(await run(() => party.get(tx, actor, id)));
}

export async function list(tx: Tx, actor: Actor, f: { q?: string; page?: number } = {}): Promise<{ rows: BidderRow[]; total: number }> {
  const page = await run(() => party.list(tx, actor, f));
  return { rows: page.rows.map(toBidder), total: page.total };
}

export async function anonymize(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  return run(() => party.anonymize(tx, by, id, reason));
}
