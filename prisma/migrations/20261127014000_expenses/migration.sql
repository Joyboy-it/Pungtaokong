-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "maker_id" UUID NOT NULL,
    "payee" TEXT,
    "vendor_ref" TEXT,
    "expense_date" DATE,
    "purpose_id" UUID,
    "description" TEXT,
    "backdated_reason" TEXT,
    "no_evidence_reason" TEXT,
    "duplicate_ack_reason" TEXT,
    "paid_on" DATE,
    "financial_account_id" UUID,
    "method" TEXT,
    "cheque_no" TEXT,
    "cheque_date" DATE,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_lines" (
    "id" UUID NOT NULL,
    "expense_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "expense_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "expenses_doc_number_key" ON "expenses"("doc_number");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_journal_entry_id_key" ON "expenses"("journal_entry_id");

-- CreateIndex
CREATE INDEX "expenses_maker_id_idx" ON "expenses"("maker_id");

-- CreateIndex
CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");

-- CreateIndex
CREATE INDEX "expense_lines_expense_id_idx" ON "expense_lines"("expense_id");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "purposes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาต: วิธีจ่ายมี 3 แบบ ยอดบรรทัดเป็นบวก และแถวที่จ่ายแล้วต้องมีข้อมูลการจ่ายและรายการสมุดรายวันครบ
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_amount_check" CHECK ("amount" > 0);

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_values_check"
  CHECK (
    ("method" IS NULL OR "method" IN ('cash', 'transfer', 'cheque'))
    AND (
      "posted_at" IS NULL
      OR (
        "doc_number" IS NOT NULL
        AND "journal_entry_id" IS NOT NULL
        AND "paid_on" IS NOT NULL
        AND "financial_account_id" IS NOT NULL
        AND "method" IS NOT NULL
      )
    )
  );

-- ห้ามลบ/ล้างทุกกรณี และแถวที่จ่ายแล้ว (posted_at ไม่ว่าง) แก้ไม่ได้
CREATE OR REPLACE FUNCTION protect_expenses()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'expenses cannot be deleted';
  END IF;
  IF OLD.posted_at IS NOT NULL THEN
    RAISE EXCEPTION 'expense % is posted and cannot be changed', OLD.id;
  END IF;
  IF NEW.id <> OLD.id OR NEW.maker_id <> OLD.maker_id THEN
    RAISE EXCEPTION 'expense % identity cannot change', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER expenses_protect
BEFORE UPDATE OR DELETE ON "expenses"
FOR EACH ROW EXECUTE FUNCTION protect_expenses();

CREATE TRIGGER expenses_no_truncate
BEFORE TRUNCATE ON "expenses"
FOR EACH STATEMENT EXECUTE FUNCTION protect_expenses();

-- บรรทัดของรายจ่ายที่จ่ายแล้วเพิ่ม แก้ ลบไม่ได้ (ร่างยังแก้ได้) และห้ามล้างทั้งตาราง
CREATE OR REPLACE FUNCTION protect_expense_lines()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_id uuid;
  parent_posted timestamptz;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'expense_lines cannot be truncated';
  END IF;
  IF TG_OP = 'INSERT' THEN
    parent_id := NEW.expense_id;
  ELSE
    parent_id := OLD.expense_id;
  END IF;
  SELECT posted_at INTO parent_posted FROM expenses WHERE id = parent_id;
  IF parent_posted IS NOT NULL THEN
    RAISE EXCEPTION 'lines of a posted expense cannot be changed';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER expense_lines_protect
BEFORE INSERT OR UPDATE OR DELETE ON "expense_lines"
FOR EACH ROW EXECUTE FUNCTION protect_expense_lines();

CREATE TRIGGER expense_lines_no_truncate
BEFORE TRUNCATE ON "expense_lines"
FOR EACH STATEMENT EXECUTE FUNCTION protect_expense_lines();
