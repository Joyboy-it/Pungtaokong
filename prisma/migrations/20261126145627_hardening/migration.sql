-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "at" SET DEFAULT clock_timestamp();

-- AlterTable
ALTER TABLE "journal_entries" ALTER COLUMN "posted_at" SET DEFAULT CURRENT_TIMESTAMP;

-- journal_lines: เพิ่มบรรทัดได้เฉพาะในธุรกรรมเดียวกับที่สร้าง entry (posted_at = เวลาเริ่มธุรกรรม)
-- กันการแทรกบรรทัดคู่สมดุลเข้า entry ที่โพสต์ไปแล้ว (ADR-0002)
CREATE OR REPLACE FUNCTION forbid_late_journal_line()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  entry_posted_at timestamptz;
BEGIN
  SELECT posted_at INTO entry_posted_at FROM journal_entries WHERE id = NEW.entry_id;
  IF entry_posted_at IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'journal_lines is immutable: lines cannot be added to a posted entry';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER journal_lines_no_late_insert
BEFORE INSERT ON "journal_lines"
FOR EACH ROW EXECUTE FUNCTION forbid_late_journal_line();

-- approval_cases: ตัวตนของเคสแก้ไม่ได้ ยอดและเงื่อนไขอนุมัติล็อกเมื่อพ้นสถานะร่าง
-- และเคสที่อนุมัติแล้วไปต่อได้แค่ posted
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
  IF OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'posted') THEN
    RAISE EXCEPTION 'approved case % can only move on to posted', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;
