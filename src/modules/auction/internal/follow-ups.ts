import type { Tx } from "@/lib/db";
import { bangkokDate } from "@/lib/time";
import { record } from "@/modules/audit";
import { can, displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { clean } from "./access";
import { figuresOf } from "./balance";
import { parseDay, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { access as accessSale } from "./sales";
import { UNKNOWN_NAME } from "./types";
import type { FollowUpInput, FollowUpRow } from "./types";

const ENTITY = "auction_follow_up";

/** บันทึกการติดตามเพิ่มได้อย่างเดียว (ฐานข้อมูลห้ามแก้และลบ) */
export async function add(tx: Tx, by: Actor, i: FollowUpInput): Promise<{ id: string }> {
  if (!can(by, "record.create") && !can(by, "report.view")) {
    throw new AuctionError("FORBIDDEN", "You may not record a follow-up");
  }
  const { state } = await accessSale(tx, by, i.saleId);
  if (state.status !== "posted") throw new AuctionError("NOT_POSTED", "Follow-ups can only be added to a posted sale");

  const note = clean(i.note);
  if (note === null) throw new AuctionError("INCOMPLETE", "Write what was done or agreed", ["note"]);
  const promisedOn = i.promisedOn === undefined || clean(i.promisedOn) === null ? null : parseDay(i.promisedOn);
  if (promisedOn !== null && promisedOn < bangkokDate(new Date())) {
    throw new AuctionError("DATE_ORDER", "The promised date cannot be in the past", ["promisedOn"]);
  }
  const figure = (await figuresOf(tx, [i.saleId])).get(i.saleId);
  if (figure?.reversed) throw new AuctionError("SALE_REVERSED", "The sale has been reversed");
  if (!figure || !figure.outstanding.gt(0)) {
    throw new AuctionError("NOT_OUTSTANDING", "Nothing is outstanding on this sale");
  }

  const assignee = clean(i.assignee);
  const created = await tx.auctionFollowUp.create({
    data: { saleId: i.saleId, note, promisedOn: promisedOn ? toDate(promisedOn) : null, assignee, createdBy: by.id },
    select: { id: true },
  });
  await record(tx, {
    actorId: by.id,
    entityType: ENTITY,
    entityId: created.id,
    action: "create",
    after: { saleId: i.saleId, note, promisedOn, assignee },
  });
  return created;
}

/** ใหม่สุดก่อน ผู้ที่มองไม่เห็นยอดขายได้ NOT_FOUND */
export async function list(tx: Tx, actor: Actor, saleId: string): Promise<FollowUpRow[]> {
  await accessSale(tx, actor, saleId);
  const rows = await tx.auctionFollowUp.findMany({ where: { saleId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const names = await displayNames(
    tx,
    rows.map((r) => r.createdBy),
  );
  return rows.map((r) => ({
    id: r.id,
    note: r.note,
    promisedOn: toDay(r.promisedOn),
    assignee: r.assignee,
    createdBy: r.createdBy,
    createdByName: names.get(r.createdBy) ?? UNKNOWN_NAME,
    createdAt: r.createdAt,
  }));
}
