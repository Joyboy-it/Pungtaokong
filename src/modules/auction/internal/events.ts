import type { Tx } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import type { Actor } from "@/modules/identity";
import { numbering } from "@/modules/numbering";
import { assertCanSee, assertMaker, canSeeAuction, clean, pageOf } from "./access";
import { figuresOf } from "./balance";
import { parsePastOrToday, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { PAGE_SIZE } from "./types";
import type { EventDetail, EventInput, EventRow, EventSummary } from "./types";

type DbEvent = NonNullable<Awaited<ReturnType<typeof load>>>;

async function load(tx: Tx, id: string) {
  return tx.auctionEvent.findUnique({ where: { id } });
}

function toRow(row: DbEvent): EventRow {
  return {
    id: row.id,
    docNumber: row.docNumber,
    name: row.name,
    heldOn: toDay(row.heldOn) as string,
    place: row.place,
    responsible: row.responsible,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function requiredName(value: string | undefined): string {
  const name = clean(value);
  if (name === null) throw new AuctionError("INCOMPLETE", "The event needs a name", ["name"]);
  return name;
}

export async function create(tx: Tx, by: Actor, i: EventInput): Promise<{ id: string; docNumber: string }> {
  assertMaker(by, "create an auction event");
  const name = requiredName(i.name);
  const heldOn = parsePastOrToday(i.heldOn ?? "");
  const issued = await numbering.next(tx, "AUC", new Date());
  const row = await tx.auctionEvent.create({
    data: {
      docNumber: issued.number,
      name,
      heldOn: toDate(heldOn),
      place: clean(i.place),
      responsible: clean(i.responsible),
      note: clean(i.note),
      createdBy: by.id,
    },
  });
  await record(tx, {
    actorId: by.id,
    entityType: "auction_event",
    entityId: row.id,
    action: "create",
    after: { docNumber: row.docNumber, name, heldOn, place: row.place, responsible: row.responsible, note: row.note },
  });
  return { id: row.id, docNumber: row.docNumber };
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<EventInput>): Promise<void> {
  assertMaker(by, "change an auction event");
  const row = await load(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Auction event ${id} not found`);

  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown, dbValue: unknown = afterValue) => {
    data[key] = dbValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };

  if (patch.name !== undefined) set("name", row.name, requiredName(patch.name));
  if (patch.place !== undefined) set("place", row.place, clean(patch.place));
  if (patch.responsible !== undefined) set("responsible", row.responsible, clean(patch.responsible));
  if (patch.note !== undefined) set("note", row.note, clean(patch.note));
  if (patch.heldOn !== undefined) {
    const day = parsePastOrToday(patch.heldOn);
    if (day !== toDay(row.heldOn)) {
      const posted = await tx.auctionSale.count({ where: { eventId: id, postedAt: { not: null } } });
      if (posted > 0) throw new AuctionError("EVENT_LOCKED", "The auction date cannot change once a sale is posted");
      set("heldOn", toDay(row.heldOn), day, toDate(day));
    }
  }
  if (Object.keys(data).length === 0) return;

  await tx.auctionEvent.update({ where: { id }, data });
  await record(tx, { actorId: by.id, entityType: "auction_event", entityId: id, action: "update", before, after });
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<EventDetail> {
  assertCanSee(actor, "Auction event");
  const row = await load(tx, id);
  if (!row) throw new AuctionError("NOT_FOUND", `Auction event ${id} not found`);
  return toRow(row);
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { page?: number } = {},
): Promise<{ rows: EventRow[]; total: number }> {
  if (!canSeeAuction(actor)) throw new AuctionError("FORBIDDEN", "You may not view auction events");
  const [rows, total] = await Promise.all([
    tx.auctionEvent.findMany({
      orderBy: [{ heldOn: "desc" }, { createdAt: "desc" }],
      skip: (pageOf(f.page) - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    tx.auctionEvent.count(),
  ]);
  return { rows: rows.map(toRow), total };
}

/** ยอดประมูลเทียบยอดรับเงินจริง นับเฉพาะยอดขายที่ Post แล้วและไม่ถูกกลับรายการ */
export async function summary(tx: Tx, actor: Actor, id: string): Promise<EventSummary> {
  await get(tx, actor, id);
  const sales = await tx.auctionSale.findMany({ where: { eventId: id }, select: { id: true } });
  const figures = await figuresOf(
    tx,
    sales.map((s) => s.id),
  );
  const active = [...figures.values()].filter((f) => f.posted && !f.reversed);
  return {
    salesTotal: toDb(sumMoney(active.map((f) => f.total))),
    paidTotal: toDb(sumMoney(active.map((f) => f.paid))),
    writtenOffTotal: toDb(sumMoney(active.map((f) => f.writtenOff))),
    outstanding: toDb(sumMoney(active.map((f) => f.outstanding))),
    saleCount: active.length,
  };
}
