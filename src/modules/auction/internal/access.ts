import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { AuctionError } from "./errors";

/** ผู้มีสิทธิ์ใดสิทธิ์หนึ่งเหล่านี้เห็นรอบประมูล ผู้ประมูล และรายงานของประมูลได้ */
export const canSeeAuction = (actor: Actor): boolean =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view");

/** ผู้ไม่มีสิทธิ์ไม่รู้ว่ามีรายการอยู่ (NOT_FOUND) */
export function assertCanSee(actor: Actor, what: string): void {
  if (!canSeeAuction(actor)) throw new AuctionError("NOT_FOUND", `${what} not found`);
}

export function assertMaker(actor: Actor, what: string): void {
  if (!can(actor, "record.create")) throw new AuctionError("FORBIDDEN", `Only a maker may ${what}`);
}

export const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
};

export function pageOf(page: number | undefined): number {
  return Math.max(1, Math.floor(page ?? 1));
}
