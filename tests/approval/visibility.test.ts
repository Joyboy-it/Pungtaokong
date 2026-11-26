import { describe, expect, it } from "vitest";
import { canView } from "@/modules/approval";
import type { Actor } from "@/modules/identity";

const actor = (id: string, roles: Actor["roles"]): Actor => ({ id, roles });
const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const record = (status: Parameters<typeof canView>[1]["status"], round = 1) => ({ makerId: OWNER, status, round });

describe("canView", () => {
  it("a draft is visible to its owner only, even to a checker", () => {
    expect(canView(actor(OWNER, ["maker"]), record("draft"))).toBe(true);
    expect(canView(actor(OTHER, ["maker"]), record("draft"))).toBe(false);
    expect(canView(actor(OTHER, ["checker"]), record("draft"))).toBe(false);
    expect(canView(actor(OTHER, ["board"]), record("draft"))).toBe(false);
  });

  it("a sent-back draft (round 2) is still owner-only", () => {
    expect(canView(actor(OTHER, ["checker"]), record("draft", 2))).toBe(false);
    expect(canView(actor(OWNER, ["maker"]), record("draft", 2))).toBe(true);
  });

  it("after submit, a maker sees only their own", () => {
    for (const status of ["pending_review", "pending_approval", "approved", "posted", "rejected"] as const) {
      expect(canView(actor(OWNER, ["maker"]), record(status))).toBe(true);
      expect(canView(actor(OTHER, ["maker"]), record(status))).toBe(false);
    }
  });

  it("after submit, reviewers, approvers, finance_admin and board see everything", () => {
    for (const role of ["checker", "approver", "finance_admin", "board"] as const) {
      expect(canView(actor(OTHER, [role]), record("pending_review"))).toBe(true);
      expect(canView(actor(OTHER, [role]), record("posted"))).toBe(true);
    }
  });

  it("system_admin sees nothing", () => {
    expect(canView(actor(OTHER, ["system_admin"]), record("posted"))).toBe(false);
    expect(canView(actor(OTHER, ["system_admin"]), record("pending_review"))).toBe(false);
  });

  it("a cancelled record never submitted (round 1) is owner-only, a cancelled sent-back one is visible", () => {
    expect(canView(actor(OTHER, ["checker"]), record("cancelled", 1))).toBe(false);
    expect(canView(actor(OTHER, ["checker"]), record("cancelled", 2))).toBe(true);
    expect(canView(actor(OWNER, ["maker"]), record("cancelled", 1))).toBe(true);
  });
});
