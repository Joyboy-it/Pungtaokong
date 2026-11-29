-- รายจ่ายใช้เส้นทาง C: ผู้ตรวจผ่านแล้วรอจ่ายได้เลย ไม่ผ่านผู้อนุมัติ (ADR 0005)
-- ไม่แก้คดีที่เปิดเป็นเส้นทาง B อยู่แล้ว

ALTER TABLE "approval_cases" DROP CONSTRAINT "approval_cases_values_check";

ALTER TABLE "approval_cases" ADD CONSTRAINT "approval_cases_values_check"
  CHECK (
    "path" IN ('A', 'B', 'C')
    AND "status" IN ('draft', 'pending_review', 'pending_approval', 'approved', 'posted', 'rejected', 'cancelled')
    AND "round" >= 1
    AND "amount" >= 0
  );
