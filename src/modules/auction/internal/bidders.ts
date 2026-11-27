import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { numbering } from "@/modules/numbering";
import { assertCanSee, assertMaker, canSeeAuction, clean, pageOf } from "./access";
import { AuctionError } from "./errors";
import { ANONYMIZED_NAME, PAGE_SIZE } from "./types";
import type { BidderInput, BidderKind, BidderRow } from "./types";

const KINDS: readonly BidderKind[] = ["person", "company"];

type DbBidder = NonNullable<Awaited<ReturnType<typeof load>>>;

async function load(tx: Tx, id: string) {
  return tx.bidder.findUnique({ where: { id } });
}

function toRow(row: DbBidder): BidderRow {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind as BidderKind,
    name: row.name,
    phone: row.phone,
    anonymized: row.anonymizedAt !== null,
    createdAt: row.createdAt,
  };
}

function checkKind(kind: string): BidderKind {
  if (!KINDS.includes(kind as BidderKind)) throw new AuctionError("INVALID", "Unknown bidder type", ["kind"]);
  return kind as BidderKind;
}

function requiredName(value: string | undefined): string {
  const name = clean(value);
  if (name === null) throw new AuctionError("INCOMPLETE", "The bidder needs a name", ["name"]);
  return name;
}

/** audit ของผู้ประมูลเก็บเฉพาะชื่อฟิลด์ที่เปลี่ยน ไม่เก็บชื่อและโทรศัพท์ เพื่อให้การลบข้อมูลส่วนบุคคลได้ผลจริง */
export async function create(tx: Tx, by: Actor, i: BidderInput): Promise<{ id: string; code: string }> {
  assertMaker(by, "register a bidder");
  const kind = checkKind(i.kind);
  const name = requiredName(i.name);
  const issued = await numbering.next(tx, "BID", new Date());
  const row = await tx.bidder.create({
    data: { code: issued.number, kind, name, phone: clean(i.phone), createdBy: by.id },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "bidder",
    entityId: row.id,
    action: "create",
    after: { code: row.code, kind, fields: ["name", ...(row.phone ? ["phone"] : [])] },
  });
  return { id: row.id, code: row.code };
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<BidderInput>): Promise<void> {
  assertMaker(by, "change a bidder");
  const row = await load(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Bidder ${id} not found`);
  if (row.anonymizedAt) throw new AuctionError("INVALID", "An anonymized bidder cannot be changed");

  const data: { kind?: BidderKind; name?: string; phone?: string | null } = {};
  if (patch.kind !== undefined) data.kind = checkKind(patch.kind);
  if (patch.name !== undefined) data.name = requiredName(patch.name);
  if (patch.phone !== undefined) data.phone = clean(patch.phone);
  if (Object.keys(data).length === 0) return;

  await tx.bidder.update({ where: { id }, data });
  await record(tx, {
    actorId: by.id,
    entityType: "bidder",
    entityId: id,
    action: "update",
    after: { fields: Object.keys(data) },
  });
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<BidderRow> {
  assertCanSee(actor, "Bidder");
  const row = await load(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Bidder ${id} not found`);
  return toRow(row);
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { q?: string; page?: number } = {},
): Promise<{ rows: BidderRow[]; total: number }> {
  if (!canSeeAuction(actor)) throw new AuctionError("FORBIDDEN", "You may not view bidders");
  const q = clean(f.q);
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { code: { contains: q, mode: "insensitive" as const } },
          { phone: { contains: q } },
        ],
      }
    : {};
  const [rows, total] = await Promise.all([
    tx.bidder.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { code: "desc" }],
      skip: (pageOf(f.page) - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    tx.bidder.count({ where }),
  ]);
  return { rows: rows.map(toRow), total };
}

/** ลบข้อมูลส่วนบุคคล: ล้างชื่อกับโทรศัพท์ ไม่ลบแถว ยอดขายเก่ายังอ้างผู้ประมูลคนนี้อยู่ */
export async function anonymize(tx: Tx, by: Actor, id: string, reason: string): Promise<void> {
  if (!can(by, "treasury.manage")) throw new AuctionError("FORBIDDEN", "Only a finance administrator may anonymize a bidder");
  const why = clean(reason);
  if (why === null) throw new AuctionError("REASON_REQUIRED", "A reason is required to anonymize a bidder");
  const row = await load(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Bidder ${id} not found`);
  if (row.anonymizedAt) throw new AuctionError("INVALID", "This bidder is already anonymized");

  await tx.bidder.update({ where: { id }, data: { name: ANONYMIZED_NAME, phone: null, anonymizedAt: new Date() } });
  await record(tx, {
    actorId: by.id,
    entityType: "bidder",
    entityId: id,
    action: "anonymize",
    before: { anonymized: false },
    after: { anonymized: true },
    reason: why,
  });
}
