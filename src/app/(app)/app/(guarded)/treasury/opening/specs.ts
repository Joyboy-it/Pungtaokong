import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { actedInRound } from "../../steps";
import type { Step } from "../../steps";
import type { OpeningActionSpec } from "./OpeningActions";

const SEND_BACK: OpeningActionSpec = {
  action: "sendBack",
  label: "ส่งกลับแก้ไข",
  question: "ส่งยอดยกมากลับให้ผู้บันทึกแก้ไข",
  confirmLabel: "ยืนยันส่งกลับแก้ไข",
  done: "ส่งกลับให้ผู้บันทึกแก้ไขแล้ว",
  reason: true,
  variant: "secondary",
};

const REJECT: OpeningActionSpec = {
  action: "reject",
  label: "ไม่อนุมัติ",
  question: "ไม่อนุมัติยอดยกมา",
  confirmLabel: "ยืนยันไม่อนุมัติ",
  done: "บันทึกการไม่อนุมัติแล้ว",
  reason: true,
  variant: "destructive",
};

/**
 * ปุ่มที่ควรแสดงตามสถานะและสิทธิ์ (เพื่อไม่ให้เห็นปุ่มที่ทำไม่ได้) เซิร์ฟเวอร์ตรวจซ้ำทุกครั้งที่กด
 * ผู้บันทึกไม่เห็นปุ่มตรวจสอบ/อนุมัติของรายการตัวเอง (แยกหน้าที่)
 */
export function openingActionSpecs(
  actor: Actor,
  detail: { status: Status; makerId: string; round: number },
  steps: Step[],
): OpeningActionSpec[] {
  const isMaker = detail.makerId === actor.id;
  const reviewed = actedInRound(steps, detail.round, actor.id, "review");
  const approved = actedInRound(steps, detail.round, actor.id, "approve");
  switch (detail.status) {
    case "draft":
      return isMaker && can(actor, "record.create")
        ? [
            {
              action: "cancel",
              label: "ยกเลิกร่าง",
              question: "ยกเลิกร่างยอดยกมา",
              confirmLabel: "ยืนยันยกเลิกร่าง",
              done: "ยกเลิกร่างแล้ว",
              reason: true,
              variant: "destructive",
            },
          ]
        : [];
    case "pending_review":
      return !isMaker && can(actor, "record.review")
        ? [
            {
              action: "review",
              label: "ตรวจสอบแล้ว",
              question: "ยืนยันว่าตรวจสอบยอดยกมา",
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
                    question: "อนุมัติยอดยกมา",
                    confirmLabel: "ยืนยันการอนุมัติ",
                    done: "อนุมัติแล้ว",
                  } satisfies OpeningActionSpec,
                ]),
            SEND_BACK,
            REJECT,
          ]
        : [];
    case "approved": {
      const specs: OpeningActionSpec[] = [];
      if (can(actor, "record.post")) {
        specs.push({
          action: "post",
          label: "บันทึกบัญชี",
          question: "บันทึกบัญชียอดยกมา",
          confirmLabel: "ยืนยันบันทึกบัญชี",
          done: "บันทึกบัญชีแล้ว",
        });
      }
      if (!isMaker && !reviewed && can(actor, "record.approve")) specs.push(REJECT);
      return specs;
    }
    case "posted":
      return isMaker && can(actor, "record.create")
        ? [
            {
              action: "reverse",
              label: "ขอกลับรายการ",
              question: "ขอกลับรายการยอดยกมา",
              confirmLabel: "ยืนยันขอกลับรายการ",
              done: "ส่งคำขอกลับรายการแล้ว รอผู้ที่เกี่ยวข้องตรวจสอบและอนุมัติ",
              reason: true,
              variant: "secondary",
            },
          ]
        : [];
    default:
      return [];
  }
}
