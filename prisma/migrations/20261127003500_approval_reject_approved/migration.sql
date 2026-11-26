-- รายการที่อนุมัติแล้วแต่ยังไม่จ่าย "ไม่อนุมัติ" ได้ (เช่น ผู้ขายยกเลิกการขาย) เพื่อปล่อยภาระผูกพัน
-- เคสที่อนุมัติแล้วจึงไปต่อได้แค่ posted หรือ rejected (ส่งกลับ draft ยังทำไม่ได้)
-- เนื้อหาอื่นของฟังก์ชันเหมือนเดิมทุกประการ (ไฟล์ migration เดิมไม่ถูกแก้)
CREATE OR REPLACE FUNCTION protect_approval_cases()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'approval_cases cannot be truncated';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'approval case % cannot be deleted', OLD.id;
  END IF;
  IF OLD.status IN ('posted', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'approval case % is final (%)', OLD.id, OLD.status;
  END IF;
  IF NEW.record_type <> OLD.record_type
     OR NEW.record_id <> OLD.record_id
     OR NEW.path <> OLD.path
     OR NEW.maker_id <> OLD.maker_id THEN
    RAISE EXCEPTION 'approval case % identity cannot change', OLD.id;
  END IF;
  IF OLD.status <> 'draft'
     AND (NEW.amount <> OLD.amount OR NEW.requirement IS DISTINCT FROM OLD.requirement) THEN
    RAISE EXCEPTION 'approval case % amount and requirement are locked after submission', OLD.id;
  END IF;
  IF OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'posted', 'rejected') THEN
    RAISE EXCEPTION 'approved case % can only move on to posted or rejected', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;
