import type { Status } from "@/modules/approval";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import type { ActionSpec } from "../ActionPanel";
import { actedInRound } from "../steps";
import type { Step } from "../steps";

export type AuctionActionKind = "submit" | "review" | "approve" | "sendBack" | "reject" | "post" | "reverse";
export type AuctionActionSpec = ActionSpec<AuctionActionKind>;

type Options = {
  /** ชื่อรายการในประโยคยืนยัน เช่น "ยอดขาย" "การรับชำระ" "หนี้สูญ" */
  noun: string;
  /** A = ตรวจแล้วบันทึกบัญชีทันที, B = ตรวจ → อนุมัติ → บันทึกบัญชี */
  path: "A" | "B";
  actor: Actor;
  record: { status: Status; makerId: string; round: number };
  steps: Step[];
  /** แสดงปุ่ม "ส่งตรวจสอบ" ให้ผู้บันทึกเมื่อเป็นร่าง (ที่ฟอร์มส่งเองแล้วไม่ต้องใช้) */
  canSubmit?: boolean;
  /** บันทึกบัญชีแล้วและยังขอยกเลิกได้ (ยังไม่ถูกยกเลิก ไม่มีคำขอค้าง) */
  canReverse?: boolean;
};

/**
 * ปุ่มที่ควรแสดงตามสถานะและสิทธิ์ของรายการประมูล (ไม่ให้เห็นปุ่มที่ทำไม่ได้) เซิร์ฟเวอร์ตรวจซ้ำทุกครั้งที่กด
 * ผู้บันทึกไม่เห็นปุ่มตรวจสอบ/อนุมัติของรายการตัวเอง (แยกหน้าที่)
 */
export function auctionActionSpecs({ noun, path, actor, record, steps, canSubmit = false, canReverse = false }: Options): AuctionActionSpec[] {
  const isMaker = record.makerId === actor.id;
  const reviewed = actedInRound(steps, record.round, actor.id, "review");
  const approved = actedInRound(steps, record.round, actor.id, "approve");

  const sendBack: AuctionActionSpec = {
    action: "sendBack",
    label: "ส่งกลับแก้ไข",
    question: `ส่ง${noun}กลับให้ผู้บันทึกแก้ไข`,
    confirmLabel: "ยืนยันส่งกลับแก้ไข",
    done: "ส่งกลับให้ผู้บันทึกแก้ไขแล้ว",
    reason: true,
    variant: "secondary",
  };
  const reject: AuctionActionSpec = {
    action: "reject",
    label: "ไม่อนุมัติ",
    question: `ไม่อนุมัติ${noun}`,
    confirmLabel: "ยืนยันไม่อนุมัติ",
    done: "บันทึกการไม่อนุมัติแล้ว",
    reason: true,
    variant: "destructive",
  };

  switch (record.status) {
    case "draft":
      return canSubmit && isMaker && can(actor, "record.create")
        ? [
            {
              action: "submit",
              label: "ส่งตรวจสอบ",
              question: `ส่งตรวจสอบ${noun}`,
              confirmLabel: "ยืนยันส่งตรวจสอบ",
              done: "ส่งตรวจสอบแล้ว",
            },
          ]
        : [];
    case "pending_review": {
      const review = !isMaker && can(actor, "record.review")
        ? [
            {
              action: "review" as const,
              label: "ตรวจสอบแล้ว",
              question: `ยืนยันว่าตรวจสอบ${noun}`,
              confirmLabel: path === "A" ? "ยืนยันและบันทึกบัญชี" : "ยืนยันการตรวจสอบ",
              done: path === "A" ? "ตรวจสอบและบันทึกบัญชีแล้ว" : "ตรวจสอบแล้ว พร้อมบันทึกบัญชี",
            },
            sendBack,
            reject,
          ]
        : [];
      const pullBack: AuctionActionSpec[] = isMaker && can(actor, "record.create")
        ? [
            {
              action: "sendBack",
              label: "ดึงกลับมาแก้ไข",
              question: `ดึง${noun}กลับมาแก้ไข`,
              confirmLabel: "ยืนยันดึงกลับ",
              done: "ดึงกลับเป็นร่างแล้ว แก้ไขได้แล้ว",
              reason: true,
              variant: "secondary",
            },
          ]
        : [];
      return [...review, ...pullBack];
    }
    case "pending_approval":
      return !isMaker && !reviewed && can(actor, "record.approve")
        ? [
            ...(approved
              ? []
              : [
                  {
                    action: "approve",
                    label: "อนุมัติ",
                    question: `อนุมัติ${noun}`,
                    confirmLabel: "ยืนยันการอนุมัติ",
                    done: "อนุมัติแล้ว",
                  } satisfies AuctionActionSpec,
                ]),
            sendBack,
            reject,
          ]
        : [];
    case "approved": {
      const specs: AuctionActionSpec[] = [];
      if (can(actor, "record.post")) {
        specs.push({
          action: "post",
          label: "บันทึกบัญชี",
          question: `บันทึกบัญชี${noun}`,
          confirmLabel: "ยืนยันบันทึกบัญชี",
          done: "บันทึกบัญชีแล้ว",
        });
      }
      if (!isMaker && !reviewed && can(actor, "record.review")) specs.push(reject);
      return specs;
    }
    case "posted":
      return canReverse && isMaker && can(actor, "record.create")
        ? [
            {
              action: "reverse",
              label: "ขอยกเลิกรายการ",
              question: `ขอยกเลิก${noun}`,
              confirmLabel: "ยืนยันขอยกเลิกรายการ",
              done: "ส่งคำขอยกเลิกรายการแล้ว รอผู้ตรวจสอบ",
              reason: true,
              variant: "secondary",
            },
          ]
        : [];
    default:
      return [];
  }
}
