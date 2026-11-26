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

describe("path B (needs approval): full flow", () => {
  it("submit -> review -> approve -> post", () => {
    expect(run({ status: "draft", action: "submit", actor: MAKER })).toEqual({
      ok: true,
      next: "pending_review",
    });
    expect(
      run({ status: "pending_review", action: "review", actor: CHECKER, roundSteps: submitted }),
    ).toEqual({ ok: true, next: "pending_approval" });
    expect(
      run({ status: "pending_approval", action: "approve", actor: APPROVER_T1, roundSteps: reviewed }),
    ).toEqual({ ok: true, next: "approved" });
    expect(run({ status: "approved", action: "post", actor: MAKER })).toEqual({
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

  it("an approver cannot approve what they reviewed in the same round", () => {
    const both: Actor = { id: "both-1", roles: ["checker", "approver"], approverTier: 1 };
    const steps: Step[] = [...submitted, { action: "review", actorId: both.id }];
    expect(
      run({ status: "pending_approval", action: "approve", actor: both, roundSteps: steps }),
    ).toEqual({ ok: false, code: "SAME_AS_REVIEWER" });
  });

  it("the maker may approve when a different user reviewed", () => {
    const makerApprover: Actor = { id: MAKER.id, roles: ["maker", "approver"], approverTier: 1 };
    expect(
      run({ status: "pending_approval", action: "approve", actor: makerApprover, roundSteps: reviewed }),
    ).toEqual({ ok: true, next: "approved" });
  });

  it("the same approver cannot approve twice", () => {
    const steps: Step[] = [...reviewed, { action: "approve", actorId: APPROVER_T1.id }];
    expect(
      run({
        status: "pending_approval",
        action: "approve",
        actor: APPROVER_T1,
        roundSteps: steps,
        requirement: { minTier: 1, requiredApprovals: 2 },
      }),
    ).toEqual({ ok: false, code: "ALREADY_APPROVED" });
  });
});

describe("approval requirement", () => {
  const two = { minTier: 1, requiredApprovals: 2 };

  it("two required approvals keep pending_approval after the first", () => {
    expect(
      run({
        status: "pending_approval",
        action: "approve",
        actor: APPROVER_T1,
        roundSteps: reviewed,
        requirement: two,
      }),
    ).toEqual({ ok: true, next: "pending_approval" });
  });

  it("the second distinct approver completes the approval", () => {
    const steps: Step[] = [...reviewed, { action: "approve", actorId: APPROVER_T1.id }];
    expect(
      run({
        status: "pending_approval",
        action: "approve",
        actor: APPROVER_T2,
        roundSteps: steps,
        requirement: two,
      }),
    ).toEqual({ ok: true, next: "approved" });
  });

  it("a tier below minTier gets TIER_TOO_LOW", () => {
    expect(
      run({
        status: "pending_approval",
        action: "approve",
        actor: APPROVER_T1,
        roundSteps: reviewed,
        requirement: { minTier: 2, requiredApprovals: 1 },
      }),
    ).toEqual({ ok: false, code: "TIER_TOO_LOW" });
  });

  it("a tier above minTier may approve", () => {
    expect(
      run({
        status: "pending_approval",
        action: "approve",
        actor: APPROVER_T2,
        roundSteps: reviewed,
        requirement: { minTier: 1, requiredApprovals: 1 },
      }),
    ).toEqual({ ok: true, next: "approved" });
  });

  it("an approver without a tier cannot approve", () => {
    const noTier: Actor = { id: "approver-x", roles: ["approver"] };
    expect(
      run({ status: "pending_approval", action: "approve", actor: noTier, roundSteps: reviewed }),
    ).toEqual({ ok: false, code: "TIER_TOO_LOW" });
  });
});

describe("send back, reject and cancel", () => {
  it("sendBack from pending_review returns to draft and needs a reason", () => {
    const base = { status: "pending_review", action: "sendBack", actor: CHECKER, roundSteps: submitted } as const;
    expect(run({ ...base })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "   " })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "เอกสารไม่ครบ" })).toEqual({ ok: true, next: "draft" });
  });

  it("sendBack from pending_approval returns to draft", () => {
    expect(
      run({
        status: "pending_approval",
        action: "sendBack",
        actor: APPROVER_T1,
        roundSteps: reviewed,
        reason: "ยอดไม่ตรง",
      }),
    ).toEqual({ ok: true, next: "draft" });
  });

  it("reject ends the record and needs a reason", () => {
    const base = { status: "pending_approval", action: "reject", actor: APPROVER_T1, roundSteps: reviewed } as const;
    expect(run({ ...base })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "ไม่อยู่ในงบ" })).toEqual({ ok: true, next: "rejected" });
  });

  it("an approver may reject an approved record with a reason", () => {
    const base = { status: "approved", action: "reject", actor: APPROVER_T1, roundSteps: reviewed } as const;
    expect(run({ ...base })).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(run({ ...base, reason: "ผู้ขายยกเลิกการขาย" })).toEqual({ ok: true, next: "rejected" });
  });

  it("the reviewer of the round cannot reject the approved record", () => {
    const reviewerAsApprover: Actor = { id: CHECKER.id, roles: ["checker", "approver"], approverTier: 1 };
    expect(
      run({ status: "approved", action: "reject", actor: reviewerAsApprover, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "SAME_AS_REVIEWER" });
  });

  it("a checker without approval rights cannot reject an approved record", () => {
    expect(
      run({ status: "approved", action: "reject", actor: CHECKER, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "NOT_PERMITTED" });
  });

  it("sendBack from approved is an illegal transition", () => {
    expect(
      run({ status: "approved", action: "sendBack", actor: APPROVER_T1, roundSteps: reviewed, reason: "x" }),
    ).toEqual({ ok: false, code: "ILLEGAL_TRANSITION" });
  });

  it("a checker cannot send back or reject their own record", () => {
    const maker: Actor = { id: MAKER.id, roles: ["maker", "checker"] };
    for (const action of ["sendBack", "reject"] as const) {
      expect(
        run({ status: "pending_review", action, actor: maker, roundSteps: submitted, reason: "x" }),
      ).toEqual({ ok: false, code: "SAME_AS_MAKER" });
    }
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
