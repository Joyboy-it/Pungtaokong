import type { Tx } from "@/lib/db";
import type { Actor } from "@/modules/identity";
import { PartyError, party } from "@/modules/parties";
import { DonationError } from "./errors";
import type { DonorInput, DonorRow } from "./types";

function lift(error: unknown): never {
  if (error instanceof PartyError) {
    const code = error.code === "PARTY_IN_USE" ? "DONOR_IN_USE" : error.code;
    throw new DonationError(code as DonationError["code"], error.message, error.fields);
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

function toDonor(row: { id: string; name: string; phone: string | null; address: string | null; note: string | null; createdAt: Date }): DonorRow {
  return { id: row.id, name: row.name, phone: row.phone, address: row.address, note: row.note, createdAt: row.createdAt };
}

/** ผู้บริจาคคือบุคคลภายนอกชนิดบุคคล ฟังก์ชันนี้เหลือไว้ให้ผู้เรียกเดิม */
export async function create(tx: Tx, by: Actor, i: DonorInput): Promise<{ id: string }> {
  const created = await run(() => party.create(tx, by, { kind: "person", name: i.name, phone: i.phone, address: i.address, note: i.note }));
  return { id: created.id };
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<DonorInput>): Promise<void> {
  return run(() => party.update(tx, by, id, { ...patch, kind: undefined }));
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<DonorRow> {
  return toDonor(await run(() => party.get(tx, actor, id)));
}

export async function list(tx: Tx, actor: Actor, f: { q?: string; page?: number } = {}): Promise<{ rows: DonorRow[]; total: number }> {
  const page = await run(() => party.list(tx, actor, f));
  return { rows: page.rows.map(toDonor), total: page.total };
}

export async function remove(tx: Tx, by: Actor, id: string): Promise<void> {
  return run(() => party.remove(tx, by, id));
}
