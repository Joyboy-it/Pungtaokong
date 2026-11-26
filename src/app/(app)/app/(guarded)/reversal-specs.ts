import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import type { ActionSpec } from "./ActionPanel";
import { actedInRound } from "./steps";
import type { Step } from "./steps";

export type ReversalActionKind = "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
export type ReversalActionSpec = ActionSpec<ReversalActionKind>;

const SEND_BACK: ReversalActionSpec = {
  action: "sendBack",
  label: "ส่งกลับให้แก้ไข",
  question: "ส่งคำขอยกเลิกรายการกลับให้ผู้ขอแก้ไข",
  confirmLabel: "ยืนยันส่งกลับแก้ไข",
  done: "ส่งคำขอกลับให้ผู้ขอแก้ไขแล้ว",
  reason: true,
  variant: "secondary",
};

const REJECT: ReversalActionSpec = {
  action: "reject",
  label: "ไม่อนุมัติ",
  question: "ไม่อนุมัติคำขอยกเลิกรายการ",
  confirmLabel: "ยืนยันไม่อนุมัติ",
  done: "บันทึกการไม่อนุมัติคำขอแล้ว",
  reason: true,
  variant: "destructive",
};

/** ปุ่มของคำขอกลับรายการตามสถานะและสิทธิ์ (ผู้ขอไม่เห็นปุ่มตรวจสอบ/อนุมัติของคำขอตัวเอง) */
export function reversalActionSpecs(
  actor: Actor,
  reversal: { status: Status; makerId: string; round: number },
  steps: Step[],
): ReversalActionSpec[] {
  const isMaker = reversal.makerId === actor.id;
  const reviewed = actedInRound(steps, reversal.round, actor.id, "review");
  const approved = actedInRound(steps, reversal.round, actor.id, "approve");
  switch (reversal.status) {
    case "draft":
      return isMaker && can(actor, "record.create")
        ? [
            {
              action: "submit",
              label: "ส่งคำขออีกครั้ง",
              question: "ส่งคำขอยกเลิกรายการให้ตรวจสอบอีกครั้ง",
              confirmLabel: "ยืนยันส่งคำขอ",
              done: "ส่งคำขอยกเลิกรายการอีกครั้งแล้ว",
              reason: true,
            },
          ]
        : [];
    case "pending_review":
      return !isMaker && can(actor, "record.review")
        ? [
            {
              action: "review",
              label: "ตรวจสอบแล้ว",
              question: "ยืนยันว่าตรวจสอบคำขอยกเลิกรายการ",
              confirmLabel: "ยืนยันการตรวจสอบ",
              done: "ตรวจสอบแล้ว ส่งต่อให้ผู้อนุมัติ",
            },
            SEND_BACK,
            REJECT,
          ]
        : [];
    case "pending_approval":
      return !isMaker && !reviewed && can(actor, "record.approve")
        ? [
            ...(approved
              ? []
              : [
                  {
                    action: "approve",
                    label: "อนุมัติ",
                    question: "อนุมัติคำขอยกเลิกรายการ",
                    confirmLabel: "ยืนยันการอนุมัติ",
                    done: "อนุมัติแล้ว",
                  } satisfies ReversalActionSpec,
                ]),
            SEND_BACK,
            REJECT,
          ]
        : [];
    case "approved": {
      const specs: ReversalActionSpec[] = [];
      if (can(actor, "record.post")) {
        specs.push({
          action: "post",
          label: "บันทึกการยกเลิก",
          question: "บันทึกบัญชีกลับรายการ",
          confirmLabel: "ยืนยันบันทึกการยกเลิก",
          done: "บันทึกการยกเลิกรายการแล้ว",
        });
      }
      if (!isMaker && !reviewed && can(actor, "record.approve")) specs.push(REJECT);
      return specs;
    }
    default:
      return [];
  }
}
