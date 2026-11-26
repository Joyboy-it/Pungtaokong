-- CreateTable
CREATE TABLE "financial_accounts" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "bank_name" TEXT,
    "account_number" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purposes" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purposes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purpose_commitments" (
    "id" UUID NOT NULL,
    "purpose_id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMPTZ(6),

    CONSTRAINT "purpose_commitments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purpose_commitments_purpose_id_idx" ON "purpose_commitments"("purpose_id");

-- CreateIndex
CREATE UNIQUE INDEX "purpose_commitments_source_type_source_id_key" ON "purpose_commitments"("source_type", "source_id");

-- ก่อนเพิ่ม FK ให้ journal_lines: ตรวจว่าไม่มี id กำพร้า (บรรทัดเดิมที่อ้างบัญชีเงิน/วัตถุประสงค์ที่ยังไม่มีตาราง)
-- ถ้ามีแถวเหลือ ให้ migration ล้มก่อนเปลี่ยนอะไร เพื่อให้คนตรวจข้อมูลเอง
DO $$
DECLARE
  orphan_count bigint;
BEGIN
  SELECT count(*) INTO orphan_count
  FROM journal_lines
  WHERE financial_account_id IS NOT NULL OR purpose_id IS NOT NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'journal_lines has % rows with financial_account_id/purpose_id; review them before adding foreign keys', orphan_count;
  END IF;
END;
$$;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "purposes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "purpose_commitments" ADD CONSTRAINT "purpose_commitments_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "purposes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาตและชื่อไม่ซ้ำ (ไม่สนตัวพิมพ์)
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_values_check"
  CHECK (
    "type" IN ('cash', 'bank')
    AND length(btrim("name")) > 0
    AND ("type" = 'cash' OR length(btrim(coalesce("bank_name", ''))) > 0)
  );

ALTER TABLE "purposes" ADD CONSTRAINT "purposes_values_check"
  CHECK (length(btrim("name")) > 0);

ALTER TABLE "purpose_commitments" ADD CONSTRAINT "purpose_commitments_amount_check"
  CHECK ("amount" > 0);

CREATE UNIQUE INDEX "financial_accounts_name_lower_key" ON "financial_accounts" (lower(btrim("name")));
CREATE UNIQUE INDEX "purposes_name_lower_key" ON "purposes" (lower(btrim("name")));

-- ภาระผูกพัน: ห้ามลบ/ล้าง และแก้ได้อย่างเดียวคือตั้ง released_at จากว่างเป็นมีค่า
CREATE OR REPLACE FUNCTION protect_purpose_commitments()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'purpose_commitments cannot be deleted';
  END IF;
  IF OLD.released_at IS NOT NULL
     OR NEW.released_at IS NULL
     OR NEW.id <> OLD.id
     OR NEW.purpose_id <> OLD.purpose_id
     OR NEW.source_type <> OLD.source_type
     OR NEW.source_id <> OLD.source_id
     OR NEW.amount <> OLD.amount
     OR NEW.created_by <> OLD.created_by
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'purpose commitment % can only be released once', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER purpose_commitments_protect
BEFORE UPDATE OR DELETE ON "purpose_commitments"
FOR EACH ROW EXECUTE FUNCTION protect_purpose_commitments();

CREATE TRIGGER purpose_commitments_no_truncate
BEFORE TRUNCATE ON "purpose_commitments"
FOR EACH STATEMENT EXECUTE FUNCTION protect_purpose_commitments();
