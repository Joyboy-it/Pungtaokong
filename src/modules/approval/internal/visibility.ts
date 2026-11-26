import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import type { Status } from "./decide";

/**
 * ใครเห็นรายการได้ (ใช้กับรายจ่าย ยอดยกมา และรายการอื่นที่ผ่านการอนุมัติ)
 * ร่าง (รวมร่างที่ถูกส่งกลับ และยกเลิกก่อนเคยส่งตรวจ): เจ้าของเท่านั้น
 * หลังส่งตรวจ: ผู้มี review/approve/report.view/audit.view เห็นทั้งหมด ผู้ที่มีแต่ record.create เห็นของตัวเอง
 */
export function canView(actor: Actor, r: { makerId: string; status: Status; round: number }): boolean {
  const isOwner = actor.id === r.makerId;
  const neverSubmitted = r.status === "draft" || (r.status === "cancelled" && r.round === 1);
  if (neverSubmitted) return isOwner;
  if (isOwner) return true;
  return (
    can(actor, "record.review") ||
    can(actor, "record.approve") ||
    can(actor, "report.view") ||
    can(actor, "audit.view")
  );
}
