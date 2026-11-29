import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";

export type Path = "A" | "B" | "C";

export type Status =
  | "draft"
  | "pending_review"
  | "pending_approval"
  | "approved"
  | "posted"
  | "rejected"
  | "cancelled";

export type Action = "submit" | "review" | "approve" | "sendBack" | "reject" | "cancel" | "post";

export type ApprovalErrorCode =
  | "ILLEGAL_TRANSITION"
  | "NOT_PERMITTED"
  | "SAME_AS_MAKER"
  | "SAME_AS_REVIEWER"
  | "ALREADY_APPROVED"
  | "TIER_TOO_LOW"
  | "REASON_REQUIRED";

export type Requirement = { minTier: number; requiredApprovals: number };

export type DecideInput = {
  path: Path;
  status: Status;
  action: Action;
  actor: Actor;
  makerId: string;
  /** ขั้นตอนที่เกิดขึ้นแล้วในรอบปัจจุบัน */
  roundSteps: { action: Action; actorId: string }[];
  /** เงื่อนไขอนุมัติที่บันทึกไว้ตอนส่งตรวจ (เส้นทาง B เท่านั้น) */
  requirement: Requirement | null;
  reason?: string;
};

export type DecideResult = { ok: true; next: Status } | { ok: false; code: ApprovalErrorCode };

const fail = (code: ApprovalErrorCode): DecideResult => ({ ok: false, code });
const ok = (next: Status): DecideResult => ({ ok: true, next });

/** ตรวจสิทธิ์และกฎแยกหน้าที่ของ "ผู้ตรวจ" */
function checkReviewer(input: DecideInput): ApprovalErrorCode | null {
  if (!can(input.actor, "record.review")) return "NOT_PERMITTED";
  if (input.actor.id === input.makerId) return "SAME_AS_MAKER";
  return null;
}

/** ตรวจสิทธิ์ ระดับ และกฎแยกหน้าที่ของ "ผู้อนุมัติ" (ไม่รวมการอนุมัติซ้ำ) */
function checkApprover(input: DecideInput): ApprovalErrorCode | null {
  if (!can(input.actor, "record.approve")) return "NOT_PERMITTED";
  if (!input.requirement) return "ILLEGAL_TRANSITION";
  if ((input.actor.approverTier ?? 0) < input.requirement.minTier) return "TIER_TOO_LOW";
  const reviewer = input.roundSteps.find((s) => s.action === "review");
  if (reviewer && reviewer.actorId === input.actor.id) return "SAME_AS_REVIEWER";
  return null;
}

/** ผู้ตรวจคนที่ไม่ได้ตรวจรอบนี้ (เส้นทาง C ก่อนจ่าย) */
function checkAnotherReviewer(input: DecideInput): ApprovalErrorCode | null {
  const problem = checkReviewer(input);
  if (problem) return problem;
  const reviewer = input.roundSteps.find((s) => s.action === "review");
  if (reviewer && reviewer.actorId === input.actor.id) return "SAME_AS_REVIEWER";
  return null;
}

const hasReason = (reason?: string) => typeof reason === "string" && reason.trim().length > 0;

/**
 * ตัดสินว่าการกระทำนี้ทำได้หรือไม่ และสถานะถัดไปคืออะไร (ฟังก์ชันบริสุทธิ์)
 * ลำดับตรวจ: ทางเปลี่ยนสถานะ → สิทธิ์/กฎแยกหน้าที่ → เหตุผล
 */
export function decide(input: DecideInput): DecideResult {
  const { path, status, action, actor } = input;

  switch (action) {
    case "submit": {
      if (status !== "draft") return fail("ILLEGAL_TRANSITION");
      if (!can(actor, "record.create") || actor.id !== input.makerId) return fail("NOT_PERMITTED");
      return ok("pending_review");
    }

    case "review": {
      if (status !== "pending_review") return fail("ILLEGAL_TRANSITION");
      const problem = checkReviewer(input);
      if (problem) return fail(problem);
      if (path === "A") return ok("posted");
      return ok("approved");
    }

    case "approve": {
      if (status !== "pending_approval" || path !== "B") return fail("ILLEGAL_TRANSITION");
      const problem = checkApprover(input);
      if (problem) return fail(problem);
      const requirement = input.requirement as Requirement;
      const approvals = input.roundSteps.filter((s) => s.action === "approve");
      if (approvals.some((s) => s.actorId === actor.id)) return fail("ALREADY_APPROVED");
      return ok(approvals.length + 1 >= requirement.requiredApprovals ? "approved" : "pending_approval");
    }

    case "post": {
      if (status !== "approved" || (path !== "B" && path !== "C")) return fail("ILLEGAL_TRANSITION");
      if (!can(actor, "record.post")) return fail("NOT_PERMITTED");
      return ok("posted");
    }

    case "sendBack":
    case "reject": {
      if (action === "sendBack" && status === "pending_review" && actor.id === input.makerId && can(actor, "record.create")) {
        if (!hasReason(input.reason)) return fail("REASON_REQUIRED");
        return ok("draft");
      }
      let problem: ApprovalErrorCode | null;
      if (status === "pending_review") problem = checkReviewer(input);
      else if (status === "pending_approval" && path === "B") problem = checkApprover(input);
      // รายการที่อนุมัติแล้วแต่ยังไม่จ่าย ปฏิเสธได้อย่างเดียว (ไม่ส่งกลับ) เช่น ผู้ขายยกเลิกการขาย
      else if (status === "approved" && (path === "B" || path === "C") && action === "reject") problem = checkAnotherReviewer(input);
      else return fail("ILLEGAL_TRANSITION");
      if (problem) return fail(problem);
      if (!hasReason(input.reason)) return fail("REASON_REQUIRED");
      return ok(action === "sendBack" ? "draft" : "rejected");
    }

    case "cancel": {
      if (status !== "draft") return fail("ILLEGAL_TRANSITION");
      if (!can(actor, "record.create") || actor.id !== input.makerId) return fail("NOT_PERMITTED");
      if (!hasReason(input.reason)) return fail("REASON_REQUIRED");
      return ok("cancelled");
    }
  }
}
