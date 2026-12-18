import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { numbering } from "@/modules/numbering";
import { assertCanSee, assertMaker, canSeeParties, clean, pageOf } from "./access";
import { PartyError } from "./errors";
import { ANONYMIZED_NAME, PAGE_SIZE } from "./types";
import type { PartyCounts, PartyInput, PartyKind, PartyRoleFilter, PartyRow, PartySort } from "./types";

const KINDS: readonly PartyKind[] = ["person", "company"];

const counted = { _count: { select: { sales: true, donations: true } } } as const;

type DbParty = {
  id: string;
  code: string;
  kind: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  anonymizedAt: Date | null;
  createdAt: Date;
  _count: { sales: number; donations: number };
};

function toRow(row: DbParty): PartyRow {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind as PartyKind,
    name: row.name,
    phone: row.phone,
    address: row.address,
    note: row.note,
    anonymized: row.anonymizedAt !== null,
    bidder: row._count.sales > 0,
    donor: row._count.donations > 0,
    salesCount: row._count.sales,
    donationsCount: row._count.donations,
    createdAt: row.createdAt,
  };
}

function checkKind(kind: string): PartyKind {
  if (!KINDS.includes(kind as PartyKind)) throw new PartyError("INVALID", "Unknown party type", ["kind"]);
  return kind as PartyKind;
}

function requiredName(value: string | undefined): string {
  const name = clean(value);
  if (name === null) throw new PartyError("INCOMPLETE", "The party needs a name", ["name"]);
  return name;
}

async function load(tx: Tx, id: string) {
  return tx.party.findUnique({ where: { id }, include: counted });
}

/** ไม่เก็บค่าชื่อ โทรศัพท์ ที่อยู่ หรือหมายเหตุใน audit */
async function audit(tx: Tx, actorId: string, id: string, action: string, fields: string[], reason?: string): Promise<void> {
  await record(tx, {
    actorId,
    entityType: "party",
    entityId: id,
    action,
    after: { fields },
    ...(reason ? { reason } : {}),
  });
}

export async function create(tx: Tx, by: Actor, i: PartyInput): Promise<{ id: string; code: string }> {
  assertMaker(by, "register a party");
  const kind = checkKind(i.kind);
  const name = requiredName(i.name);
  const phone = clean(i.phone);
  const address = clean(i.address);
  const note = clean(i.note);
  const code = (await numbering.next(tx, "PTY", new Date())).number;
  const row = await tx.party.create({
    data: { code, kind, name, phone, address, note, createdBy: by.id },
    select: { id: true, code: true },
  });
  await audit(tx, by.id, row.id, "create", ["kind", "name", ...(phone ? ["phone"] : []), ...(address ? ["address"] : []), ...(note ? ["note"] : [])]);
  return row;
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<PartyInput>): Promise<void> {
  assertMaker(by, "change a party");
  const row = await load(tx, id);
  if (!row) throw new PartyError("NOT_FOUND", `Party ${id} not found`);
  if (row.anonymizedAt) throw new PartyError("INVALID", "An anonymized party cannot be changed");

  const data: { kind?: PartyKind; name?: string; phone?: string | null; address?: string | null; note?: string | null } = {};
  if (patch.kind !== undefined) data.kind = checkKind(patch.kind);
  if (patch.name !== undefined) data.name = requiredName(patch.name);
  if (patch.phone !== undefined) data.phone = clean(patch.phone);
  if (patch.address !== undefined) data.address = clean(patch.address);
  if (patch.note !== undefined) data.note = clean(patch.note);
  if (Object.keys(data).length === 0) return;

  await tx.party.update({ where: { id }, data });
  await audit(tx, by.id, id, "update", Object.keys(data));
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<PartyRow> {
  assertCanSee(actor, "Party");
  const row = await load(tx, id);
  if (!row) throw new PartyError("NOT_FOUND", `Party ${id} not found`);
  return toRow(row);
}

function orderOf(sort: PartySort | undefined): Prisma.PartyOrderByWithRelationInput[] {
  if (sort === "name") return [{ name: "asc" }, { code: "asc" }];
  if (sort === "code") return [{ code: "asc" }];
  return [{ createdAt: "desc" }, { code: "desc" }];
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { q?: string; page?: number; pageSize?: number; kind?: PartyKind; role?: PartyRoleFilter; sort?: PartySort } = {},
): Promise<{ rows: PartyRow[]; total: number }> {
  if (!canSeeParties(actor)) throw new PartyError("FORBIDDEN", "You may not view parties");
  const q = clean(f.q);
  const filters: Prisma.PartyWhereInput[] = [];
  if (q) {
    filters.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
        { address: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (f.kind && KINDS.includes(f.kind)) {
    filters.push({ kind: f.kind });
  }
  if (f.role === "bidder") filters.push({ sales: { some: {} } });
  else if (f.role === "donor") filters.push({ donations: { some: {} } });
  else if (f.role === "both") filters.push({ sales: { some: {} }, donations: { some: {} } });
  else if (f.role === "none") filters.push({ sales: { none: {} }, donations: { none: {} } });

  const where: Prisma.PartyWhereInput = filters.length > 0 ? { AND: filters } : {};
  const size = f.pageSize ? Math.min(100, Math.max(1, Math.floor(f.pageSize))) : PAGE_SIZE;
  const [rows, total] = await Promise.all([
    tx.party.findMany({
      where,
      include: counted,
      orderBy: orderOf(f.sort),
      skip: (pageOf(f.page) - 1) * size,
      take: size,
    }),
    tx.party.count({ where }),
  ]);
  return { rows: rows.map(toRow), total };
}

export async function summary(tx: Tx, actor: Actor): Promise<PartyCounts> {
  if (!canSeeParties(actor)) throw new PartyError("FORBIDDEN", "You may not view parties");
  const [all, person, company, bidder, donor, unused] = await Promise.all([
    tx.party.count(),
    tx.party.count({ where: { kind: "person" } }),
    tx.party.count({ where: { kind: "company" } }),
    tx.party.count({ where: { sales: { some: {} } } }),
    tx.party.count({ where: { donations: { some: {} } } }),
    tx.party.count({ where: { sales: { none: {} }, donations: { none: {} } } }),
  ]);
  return { all, person, company, bidder, donor, unused };
}

export async function remove(tx: Tx, by: Actor, id: string): Promise<void> {
  assertMaker(by, "delete a party");
  const row = await load(tx, id);
  if (!row) throw new PartyError("NOT_FOUND", `Party ${id} not found`);
  if (row._count.sales > 0 || row._count.donations > 0) {
    throw new PartyError("PARTY_IN_USE", "This party is used on a sale or a donation and cannot be deleted");
  }
  await tx.party.delete({ where: { id } });
  await audit(tx, by.id, id, "delete", []);
}

/** ล้างชื่อ โทรศัพท์ ที่อยู่ และหมายเหตุ ไม่ลบแถว และไม่แก้ชื่อที่คัดลอกไว้บนรายการที่ Post แล้ว */
export async function anonymize(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  if (!can(by, "treasury.manage")) throw new PartyError("FORBIDDEN", "Only a finance administrator may anonymize a party");
  const why = clean(reason);
  if (why === null) throw new PartyError("REASON_REQUIRED", "A reason is required to anonymize a party");
  const row = await load(tx, id);
  if (!row) throw new PartyError("NOT_FOUND", `Party ${id} not found`);
  if (row.anonymizedAt) throw new PartyError("INVALID", "This party is already anonymized");

  await tx.party.update({
    where: { id },
    data: { name: ANONYMIZED_NAME, phone: null, address: null, note: null, anonymizedAt: new Date() },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "party",
    entityId: id,
    action: "anonymize",
    before: { anonymized: false },
    after: { anonymized: true },
    reason: why,
  });
}
