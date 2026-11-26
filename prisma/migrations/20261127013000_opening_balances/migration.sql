-- CreateTable
CREATE TABLE "opening_balances" (
    "id" UUID NOT NULL,
    "financial_account_id" UUID NOT NULL,
    "as_of" DATE,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "opening_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opening_balance_lines" (
    "id" UUID NOT NULL,
    "opening_balance_id" UUID NOT NULL,
    "purpose_id" UUID,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "opening_balance_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "opening_balances_journal_entry_id_key" ON "opening_balances"("journal_entry_id");

-- CreateIndex
CREATE INDEX "opening_balances_financial_account_id_idx" ON "opening_balances"("financial_account_id");

-- CreateIndex
CREATE INDEX "opening_balance_lines_opening_balance_id_idx" ON "opening_balance_lines"("opening_balance_id");

-- AddForeignKey
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "opening_balance_lines" ADD CONSTRAINT "opening_balance_lines_opening_balance_id_fkey" FOREIGN KEY ("opening_balance_id") REFERENCES "opening_balances"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "opening_balance_lines" ADD CONSTRAINT "opening_balance_lines_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "purposes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาต: ยอดบรรทัดเป็นบวก และแถวที่ Post แล้วต้องมีวันที่ เลขที่ และรายการสมุดรายวันครบ
ALTER TABLE "opening_balance_lines" ADD CONSTRAINT "opening_balance_lines_amount_check" CHECK ("amount" > 0);

ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_posted_check"
  CHECK (
    "posted_at" IS NULL
    OR ("as_of" IS NOT NULL AND "doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL)
  );

-- หนึ่งบรรทัดต่อวัตถุประสงค์ในเอกสารเดียว โดยเงินทั่วไป (purpose_id ว่าง) นับเป็นค่าเดียว
CREATE UNIQUE INDEX "opening_balance_lines_one_per_purpose"
  ON "opening_balance_lines" ("opening_balance_id", COALESCE("purpose_id", '00000000-0000-0000-0000-000000000000'::uuid));

-- ห้ามลบ/ล้างทุกกรณี และแถวที่ Post แล้วแก้ไม่ได้
CREATE OR REPLACE FUNCTION protect_opening_balances()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'opening_balances cannot be deleted';
  END IF;
  IF OLD.posted_at IS NOT NULL THEN
    RAISE EXCEPTION 'opening balance % is posted and cannot be changed', OLD.id;
  END IF;
  IF NEW.id <> OLD.id
     OR NEW.financial_account_id <> OLD.financial_account_id
     OR NEW.maker_id <> OLD.maker_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'opening balance % identity cannot change', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER opening_balances_protect
BEFORE UPDATE OR DELETE ON "opening_balances"
FOR EACH ROW EXECUTE FUNCTION protect_opening_balances();

CREATE TRIGGER opening_balances_no_truncate
BEFORE TRUNCATE ON "opening_balances"
FOR EACH STATEMENT EXECUTE FUNCTION protect_opening_balances();

-- บรรทัดของยอดยกมาที่ Post แล้วเพิ่ม แก้ ลบไม่ได้ (ร่างยังแก้ได้) และห้ามล้างทั้งตาราง
CREATE OR REPLACE FUNCTION protect_opening_balance_lines()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_id uuid;
  parent_posted timestamptz;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'opening_balance_lines cannot be truncated';
  END IF;
  IF TG_OP = 'INSERT' THEN
    parent_id := NEW.opening_balance_id;
  ELSE
    parent_id := OLD.opening_balance_id;
  END IF;
  SELECT posted_at INTO parent_posted FROM opening_balances WHERE id = parent_id;
  IF parent_posted IS NOT NULL THEN
    RAISE EXCEPTION 'lines of a posted opening balance cannot be changed';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER opening_balance_lines_protect
BEFORE INSERT OR UPDATE OR DELETE ON "opening_balance_lines"
FOR EACH ROW EXECUTE FUNCTION protect_opening_balance_lines();

CREATE TRIGGER opening_balance_lines_no_truncate
BEFORE TRUNCATE ON "opening_balance_lines"
FOR EACH STATEMENT EXECUTE FUNCTION protect_opening_balance_lines();
