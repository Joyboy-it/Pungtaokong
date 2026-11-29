import { describe, expect, it } from "vitest";
import { decide } from "@/modules/approval";
import type { Action, Path, Status } from "@/modules/approval";
import type { Actor, Role } from "@/modules/identity";

const MAKER: Actor = { id: "maker-1", roles: ["maker"] };
const CHECKER: Actor = { id: "checker-1", roles: ["checker"] };
const APPROVER_T1: Actor = { id: "approver-1", roles: ["approver"], approverTier: 1 };
const APPROVER_T2: Actor = { id: "approver-2", roles: ["approver"], approverTier: 2 };
const FINANCE: Actor = { id: "finance-1", roles: ["finance_admin"] };

type Step = { action: Action; actorId: string };

function run(opts: {
  path?: Path;
  status: Status;
  action: Action;
  actor: Actor;
  makerId?: string;
  roundSteps?: Step[];
  requirement?: { minTier: number; requiredApprovals: number } | null;
  reason?: string;
}) {
  const path = opts.path ?? "B";
  return decide({
    path,
    status: opts.status,
    action: opts.action,
    actor: opts.actor,
    makerId: opts.makerId ?? MAKER.id,
    roundSteps: opts.roundSteps ?? [],
    requirement:
      opts.requirement !== undefined
        ? opts.requirement
        : path === "B"
          ? { minTier: 1, requiredApprovals: 1 }
          : null,
    reason: opts.reason,
  });
}

const submitted: Step[] = [{ action: "submit", actorId: MAKER.id }];
const reviewed: Step[] = [...submitted, { action: "review", actorId: CHECKER.id }];

describe("path A (income): draft -> pending_review -> posted", () => {
  it("submit moves draft to pending_review", () => {
    expect(run({ path: "A", status: "draft", action: "submit", actor: MAKER })).toEqual({
      ok: true,
      next: "pending_review",
    });
  });

  it("review posts the record", () => {
    expect(
      run({ path: "A", status: "pending_review", action: "review", actor: CHECKER, roundSteps: submitted }),
    ).toEqual({ ok: true, next: "posted" });
  });

  it("approve and post are illegal on path A", () => {
    expect(
      run({ path: "A", status: "pending_review", action: "approve", actor: APPROVER_T1 }),
    ).toEqual({ ok: false, code: "ILLEGAL_TRANSITION" });
    expect(run({ path: "A", status: "approved", action: "post", actor: MAKER })).toEqual({
      ok: false,
      code: "ILLEGAL_TRANSITION",
    });
  });
});

describe("path B (checker then post): full flow", () => {
  it("submit -> review -> post, and review does not need a limit", () => {
    expect(run({ status: "draft", action: "submit", actor: MAKER, requirement: null })).toEqual({
      ok: true,
      next: "pending_review",
    });
    expect(
      run({ status: "pending_review", action: "review", actor: CHECKER, roundSteps: submitted, requirement: null }),
    ).toEqual({ ok: true, next: "approved" });
    expect(run({ status: "approved", action: "post", actor: MAKER, requirement: null })).toEqual({
      ok: true,
      next: "posted",
    });
  });

  it("finance_admin may post an approved record", () => {
    expect(run({ status: "approved", action: "post", actor: FINANCE })).toEqual({
      ok: true,
      next: "posted",
    });
  });

  it("post is only allowed from approved", () => {
    expect(run({ status: "pending_approval", action: "post", actor: MAKER })).toEqual({
      ok: false,
      code: "ILLEGAL_TRANSITION",
    });
  });
});

describe("path C (expense): review makes it ready to pay, with no approver", () => {
  const payer: Actor = { id: "payer-1", roles: ["maker"] };

  it("review goes straight to approved and does not need a limit", () => {
    expect(
      run({ path: "C", status: "pending_review", action: "review", actor: CHECKER, roundSteps: submitted, requirement: null }),
    ).toEqual({ ok: true, next: "approved" });
  });

  it("the maker cannot review, and post is allowed once approved", () => {
    const maker: Actor = { id: MAKER.id, roles: ["maker", "checker"] };
    expect(
      run({ path: "C", status: "pending_review", action: "review", actor: maker, roundSteps: submitted, requirement: null }),
    ).toEqual({ ok: false, code: "SAME_AS_MAKER" });
    expect(run({ path: "C", status: "approved", action: "post", actor: payer, requirement: null })).toEqual({
      ok: true,
      next: "posted",
    });
  });

  it("another checker can reject before pay, but the reviewer of this round cannot", () => {
    const other: Actor = { id: "checker-2", roles: ["checker"] };
    expect(
      run({
        path: "C",
        status: "approved",
        action: "reject",
        actor: CHECKER,
        roundSteps: reviewed,
        requirement: null,
        reason: "ไม่ควรจ่าย",
      }),
    ).toEqual({ ok: false, code: "SAME_AS_REVIEWER" });
    expect(
      run({
        path: "C",
        status: "approved",
        action: "reject",
        actor: other,
        roundSteps: reviewed,
        requirement: null,
        reason: "ไม่ควรจ่าย",
      }),
    ).toEqual({ ok: true, next: "rejected" });
  });
});

describe("segregation of duties", () => {
  it("the maker cannot review their own record", () => {
    const maker: Actor = { id: MAKER.id, roles: ["maker", "checker"] };
    expect(
      run({ status: "pending_review", action: "review", actor: maker, roundSteps: submitted }),
    ).toEqual({ ok: false, code: "SAME_AS_MAKER" });
  });

  it("a user holding maker+checker+approver cannot review their own record", () => {
    const everything: Actor = { id: MAKER.id, roles: ["maker", "checker", "approver"], approverTier: 3 };
    expect(
      run({ status: "pending_review", action: "review", actor: everything, roundSteps: submitted }),
    ).toEqual({ ok: false, code: "SAME_AS_MAKER" });
  });

  it("an approver cannot approve, because that step is no longer granted", () => {
    expect(
      run({ status: "pending_approval", action: "approve", actor: APPROVER_T2, roundSteps: reviewed }),
    ).toEqual({ ok: false, code: "NOT_PERMITTED" });
  });
});

describe("send back, reject and cancel", () => {
  it("sendBack from pending_review returns to draft and needs a reason", () => {
    const base = { status: "pending_review", action: "sendBack", actor: CHECKER, roundSteps: submitted } as const;
    expect(run({ ...base })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "   " })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "เอกสารไม่ครบ" })).toEqual({ ok: true, next: "draft" });
  });

  it("lets the maker pull their own pending review back to draft", () => {
    expect(run({ status: "pending_review", action: "sendBack", actor: MAKER, reason: "คีย์ผิด" })).toEqual({ ok: true, next: "draft" });
    expect(run({ status: "pending_review", action: "sendBack", actor: MAKER })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ status: "pending_review", action: "reject", actor: MAKER, reason: "ไม่เอา" })).toEqual({ ok: false, code: "NOT_PERMITTED" });
  });

  it("an approver cannot send back or reject a pending approval case", () => {
    expect(
      run({
        status: "pending_approval",
        action: "sendBack",
        actor: APPROVER_T1,
        roundSteps: reviewed,
        reason: "ยอดไม่ตรง",
      }),
    ).toEqual({ ok: false, code: "NOT_PERMITTED" });
    expect(
      run({ status: "pending_approval", action: "reject", actor: APPROVER_T1, roundSteps: reviewed, reason: "ไม่อยู่ในงบ" }),
    ).toEqual({ ok: false, code: "NOT_PERMITTED" });
  });

  it("another checker can reject an approved path B record, but the reviewer of this round cannot", () => {
    const other: Actor = { id: "checker-2", roles: ["checker"] };
    expect(
      run({ status: "approved", action: "reject", actor: CHECKER, roundSteps: reviewed, requirement: null, reason: "ผู้ขายยกเลิกการขาย" }),
    ).toEqual({ ok: false, code: "SAME_AS_REVIEWER" });
    expect(
      run({ status: "approved", action: "reject", actor: other, roundSteps: reviewed, requirement: null }),
    ).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(
      run({ status: "approved", action: "reject", actor: other, roundSteps: reviewed, requirement: null, reason: "ผู้ขายยกเลิกการขาย" }),
    ).toEqual({ ok: true, next: "rejected" });
  });

  it("the reviewer of the round cannot reject the approved record", () => {
    const reviewerAsApprover: Actor = { id: CHECKER.id, roles: ["checker", "approver"], approverTier: 1 };
    expect(
      run({ status: "approved", action: "reject", actor: reviewerAsApprover, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "SAME_AS_REVIEWER" });
  });

  it("an approver who cannot review cannot reject an approved record", () => {
    expect(
      run({ status: "approved", action: "reject", actor: APPROVER_T1, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "NOT_PERMITTED" });
  });

  it("sendBack from approved is an illegal transition", () => {
    expect(
      run({ status: "approved", action: "sendBack", actor: APPROVER_T1, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "ILLEGAL_TRANSITION" });
  });

  it("a checker cannot reject their own record, and may only pull it back as the maker", () => {
    const maker: Actor = { id: MAKER.id, roles: ["maker", "checker"] };
    expect(
      run({ status: "pending_review", action: "reject", actor: maker, roundSteps: submitted, reason: "x" }),
    ).toEqual({ ok: false, code: "SAME_AS_MAKER" });
    expect(
      run({ status: "pending_review", action: "sendBack", actor: maker, roundSteps: submitted, reason: "คีย์ผิด" }),
    ).toEqual({ ok: true, next: "draft" });
  });

  it("only the maker may cancel a draft, with a reason", () => {
    expect(run({ status: "draft", action: "cancel", actor: MAKER, reason: "ซ้ำ" })).toEqual({
      ok: true,
      next: "cancelled",
    });
    expect(run({ status: "draft", action: "cancel", actor: MAKER })).toEqual({
      ok: false,
      code: "REASON_REQUIRED",
    });
    const otherMaker: Actor = { id: "maker-2", roles: ["maker"] };
    expect(run({ status: "draft", action: "cancel", actor: otherMaker, reason: "ซ้ำ" })).toEqual({
      ok: false,
      code: "NOT_PERMITTED",
    });
  });
});

describe("permissions and terminal states", () => {
  it.each(["posted", "rejected", "cancelled"] as const)(
    "%s rejects every action with ILLEGAL_TRANSITION",
    (status) => {
      const actions: Action[] = ["submit", "review", "approve", "sendBack", "reject", "cancel", "post"];
      for (const action of actions) {
        expect(run({ status, action, actor: APPROVER_T2, reason: "x" })).toEqual({
          ok: false,
          code: "ILLEGAL_TRANSITION",
        });
      }
    },
  );

  it("only the maker of the record may submit it", () => {
    const otherMaker: Actor = { id: "maker-2", roles: ["maker"] };
    expect(run({ status: "draft", action: "submit", actor: otherMaker })).toEqual({
      ok: false,
      code: "NOT_PERMITTED",
    });
  });

  it("an actor without the permission gets NOT_PERMITTED", () => {
    const cases: [Status, Action, Role][] = [
      ["draft", "submit", "checker"],
      ["pending_review", "review", "maker"],
      ["pending_approval", "approve", "checker"],
      ["approved", "post", "checker"],
    ];
    for (const [status, action, role] of cases) {
      const actor: Actor = { id: "someone", roles: [role], approverTier: 5 };
      expect(run({ status, action, actor, roundSteps: reviewed })).toEqual({
        ok: false,
        code: "NOT_PERMITTED",
      });
    }
  });

  it("system_admin cannot act on any step", () => {
    const admin: Actor = { id: "admin-1", roles: ["system_admin"], approverTier: 9 };
    const cases: [Status, Action][] = [
      ["draft", "submit"],
      ["pending_review", "review"],
      ["pending_approval", "approve"],
      ["approved", "post"],
    ];
    for (const [status, action] of cases) {
      expect(run({ status, action, actor: admin, roundSteps: reviewed })).toEqual({
        ok: false,
        code: "NOT_PERMITTED",
      });
    }
  });
});
