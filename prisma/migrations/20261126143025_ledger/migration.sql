-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "occurred_on" DATE NOT NULL,
    "memo" TEXT,
    "reverses_id" UUID,
    "created_by" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "debit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "financial_account_id" UUID,
    "purpose_id" UUID,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_key_key" ON "accounts"("key");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_code_key" ON "accounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_reverses_id_key" ON "journal_entries"("reverses_id");

-- CreateIndex
CREATE INDEX "journal_lines_entry_id_idx" ON "journal_lines"("entry_id");

-- CreateIndex
CREATE INDEX "journal_lines_account_id_idx" ON "journal_lines"("account_id");

-- CreateIndex
CREATE INDEX "journal_lines_financial_account_id_idx" ON "journal_lines"("financial_account_id");

-- CreateIndex
CREATE INDEX "journal_lines_purpose_id_idx" ON "journal_lines"("purpose_id");

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ชนิดบัญชีที่อนุญาต
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_type_check"
  CHECK ("type" IN ('asset', 'liability', 'equity', 'revenue', 'expense'));

-- แต่ละบรรทัดมีเดบิตหรือเครดิตข้างเดียว และเป็นบวก
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_one_side_check"
  CHECK ("debit" >= 0 AND "credit" >= 0 AND (("debit" = 0) <> ("credit" = 0)));

-- ห้ามแก้ ลบ หรือล้างสมุดรายวัน (ADR-0002) การแก้ไขทำโดยกลับรายการเท่านั้น
CREATE OR REPLACE FUNCTION forbid_journal_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is immutable: use a reversal entry', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER journal_entries_immutable
BEFORE UPDATE OR DELETE ON "journal_entries"
FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

CREATE TRIGGER journal_entries_no_truncate
BEFORE TRUNCATE ON "journal_entries"
FOR EACH STATEMENT EXECUTE FUNCTION forbid_journal_mutation();

CREATE TRIGGER journal_lines_immutable
BEFORE UPDATE OR DELETE ON "journal_lines"
FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

CREATE TRIGGER journal_lines_no_truncate
BEFORE TRUNCATE ON "journal_lines"
FOR EACH STATEMENT EXECUTE FUNCTION forbid_journal_mutation();

-- ตรวจเมื่อ commit: ทุก entry มีอย่างน้อย 2 บรรทัด และเดบิตรวม = เครดิตรวม
CREATE OR REPLACE FUNCTION check_journal_entry_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_id uuid;
  line_count integer;
  total_debit numeric;
  total_credit numeric;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    target_id := NEW.id;
  ELSE
    target_id := NEW.entry_id;
  END IF;

  SELECT count(*), COALESCE(sum(debit), 0), COALESCE(sum(credit), 0)
    INTO line_count, total_debit, total_credit
    FROM journal_lines
   WHERE entry_id = target_id;

  IF line_count < 2 THEN
    RAISE EXCEPTION 'journal entry % must have at least 2 lines', target_id;
  END IF;
  IF total_debit <> total_credit THEN
    RAISE EXCEPTION 'journal entry % is not balanced (debit %, credit %)',
      target_id, total_debit, total_credit;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER journal_entries_balanced
AFTER INSERT ON "journal_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_journal_entry_balanced();

CREATE CONSTRAINT TRIGGER journal_lines_balanced
AFTER INSERT ON "journal_lines"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_journal_entry_balanced();
