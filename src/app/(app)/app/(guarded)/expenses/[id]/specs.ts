import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import type { ActionSpec } from "../../ActionPanel";
import { actedInRound } from "../../steps";
import type { Step } from "../../steps";

export type ExpenseActionKind = "review" | "approve" | "sendBack" | "reject" | "cancel";
export type ExpenseActionSpec = ActionSpec<ExpenseActionKind>;

const SEND_BACK: ExpenseActionSpec = {
  action: "sendBack",
  label: "ส่งกลับให้แก้ไข",
  question: "ส่งรายจ่ายกลับให้ผู้บันทึกแก้ไข",
  confirmLabel: "ยืนยันส่งกลับแก้ไข",
  done: "ส่งกลับให้ผู้บันทึกแก้ไขแล้ว",
  reason: true,
  variant: "secondary",
};

const REJECT: ExpenseActionSpec = {
  action: "reject",
  label: "ไม่อนุมัติ",
  question: "ไม่อนุมัติรายจ่าย",
  confirmLabel: "ยืนยันไม่อนุมัติ",
  done: "บันทึกการไม่อนุมัติแล้ว",
  reason: true,
  variant: "destructive",
};

export type ExpenseView = {
  /** ปุ่มทำคำสั่ง (ผ่านกล่องยืนยัน) */
  specs: ExpenseActionSpec[];
  /** ลิงก์ไปหน้าอื่น */
  canEdit: boolean;
  canPay: boolean;
  canReverse: boolean;
};

/**
 * ปุ่มและลิงก์ที่ควรแสดงตามสถานะและสิทธิ์ (ซ่อนปุ่มที่กดไม่ได้) เซิร์ฟเวอร์ตรวจซ้ำทุกครั้งที่กด
 * ผู้บันทึกไม่เห็นปุ่มตรวจสอบ/อนุมัติของรายการตัวเอง (แยกหน้าที่) ไม่มีปุ่มลบในทุกสถานะ
 * `reversal` คือคำขอกลับรายการล่าสุด (ถ้ามี) ขอใหม่ได้เมื่อไม่มี หรือคำขอเดิมไม่อนุมัติ/ยกเลิกไปแล้ว
 */
export function expenseView(
  actor: Actor,
  detail: { status: Status; makerId: string; round: number; history: Step[]; reversal: { status: Status } | null },
): ExpenseView {
  const isMaker = detail.makerId === actor.id;
  // ผู้ตรวจของรอบนี้อนุมัติ/ไม่อนุมัติไม่ได้ และผู้ที่อนุมัติไปแล้วอนุมัติซ้ำไม่ได้ (เซิร์ฟเวอร์ตรวจซ้ำ)
  const reviewed = actedInRound(detail.history, detail.round, actor.id, "review");
  const approved = actedInRound(detail.history, detail.round, actor.id, "approve");
  const none: ExpenseView = { specs: [], canEdit: false, canPay: false, canReverse: false };
  switch (detail.status) {
    case "draft": {
      const owner = isMaker && can(actor, "record.create");
      return {
        ...none,
        canEdit: owner,
        specs: owner
          ? [
              {
                action: "cancel",
                label: "ยกเลิกร่าง",
                question: "ยกเลิกร่างรายจ่าย",
                confirmLabel: "ยืนยันยกเลิกร่าง",
                done: "ยกเลิกร่างแล้ว",
                reason: true,
                variant: "destructive",
              },
            ]
          : [],
      };
    }
    case "pending_review":
      return {
        ...none,
        specs:
          !isMaker && can(actor, "record.review")
            ? [
                {
                  action: "review",
                  label: "ตรวจสอบแล้ว",
                  question: "ยืนยันว่าตรวจสอบรายจ่าย",
                  confirmLabel: "ยืนยันการตรวจสอบ",
                  done: "ตรวจสอบแล้ว ส่งต่อให้ผู้อนุมัติ",
                },
                SEND_BACK,
                REJECT,
              ]
            : [],
      };
    case "pending_approval":
      return {
        ...none,
        specs:
          !isMaker && !reviewed && can(actor, "record.approve")
            ? [
                ...(approved
                  ? []
                  : [
                      {
                        action: "approve",
                        label: "อนุมัติ",
                        question: "อนุมัติรายจ่าย",
                        confirmLabel: "ยืนยันการอนุมัติ",
                        done: "อนุมัติแล้ว",
                      } satisfies ExpenseActionSpec,
                    ]),
                SEND_BACK,
                REJECT,
              ]
            : [],
      };
    case "approved":
      return {
        ...none,
        canPay: can(actor, "record.post"),
        specs: !isMaker && !reviewed && can(actor, "record.approve") ? [REJECT] : [],
      };
    case "posted": {
      const closed = detail.reversal === null || detail.reversal.status === "rejected" || detail.reversal.status === "cancelled";
      return { ...none, canReverse: closed && can(actor, "record.create") };
    }
    default:
      return none;
  }
}
