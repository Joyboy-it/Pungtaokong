import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { DonationError } from "./errors";

export const canSeeDonations = (actor: Actor): boolean =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view");

export function assertCanSee(actor: Actor, what: string): void {
  if (!canSeeDonations(actor)) throw new DonationError("NOT_FOUND", `${what} not found`);
}

export function assertMaker(actor: Actor, what: string): void {
  if (!can(actor, "record.create")) throw new DonationError("FORBIDDEN", `Only a maker may ${what}`);
}

export const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
};

export function pageOf(page: number | undefined): number {
  return Math.max(1, Math.floor(page ?? 1));
}
