import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import type { TransferActionSpec } from "./TransferActions";

const SEND_BACK: TransferActionSpec = {
  action: "sendBack",
  label: "ส่งกลับแก้ไข",
  question: "ส่งรายการโอนเงินกลับให้ผู้บันทึกแก้ไข",
  confirmLabel: "ยืนยันส่งกลับแก้ไข",
  done: "ส่งกลับให้ผู้บันทึกแก้ไขแล้ว",
  reason: true,
  variant: "secondary",
};

const REJECT: TransferActionSpec = {
  action: "reject",
  label: "ไม่อนุมัติ",
  question: "ไม่อนุมัติรายการโอนเงิน",
  confirmLabel: "ยืนยันไม่อนุมัติ",
  done: "บันทึกการไม่อนุมัติแล้ว",
  reason: true,
  variant: "destructive",
};

/**
 * ปุ่มที่ควรแสดงตามสถานะและสิทธิ์สำหรับรายการโอนเงินระหว่างบัญชี (เส้นทาง A: Maker → Checker → Post)
 */
export function transferActionSpecs(
  actor: Actor,
  detail: { status: Status; makerId: string },
): TransferActionSpec[] {
  const isMaker = detail.makerId === actor.id;
  switch (detail.status) {
    case "draft":
      return isMaker && can(actor, "record.create")
        ? [
            {
              action: "cancel",
              label: "ยกเลิกร่าง",
              question: "ยกเลิกร่างรายการโอนเงิน",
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
              label: "ตรวจสอบและบันทึกโอนเงิน",
              question: "ยืนยันว่าตรวจสอบรายการโอนเงินและบันทึกบัญชีทันที",
              confirmLabel: "ยืนยันบันทึกโอนเงิน",
              done: "ตรวจสอบและบันทึกโอนเงินเรียบร้อยแล้ว",
            },
            SEND_BACK,
            REJECT,
          ]
        : [];
    case "posted":
      return isMaker && can(actor, "record.create")
        ? [
            {
              action: "reverse",
              label: "ขอกลับรายการ",
              question: "ขอกลับรายการโอนเงิน",
              confirmLabel: "ยืนยันขอกลับรายการ",
              done: "ส่งคำขอกลับรายการแล้ว รอผู้ตรวจสอบ",
              reason: true,
              variant: "secondary",
            },
          ]
        : [];
    default:
      return [];
  }
}
