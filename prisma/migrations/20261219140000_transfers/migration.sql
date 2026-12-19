-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "from_account_id" UUID NOT NULL,
    "to_account_id" UUID NOT NULL,
    "amount" DECIMAL(18,2),
    "transferred_on" DATE,
    "note" TEXT,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "transfers_journal_entry_id_key" ON "transfers"("journal_entry_id");

-- CreateIndex
CREATE INDEX "transfers_from_account_id_idx" ON "transfers"("from_account_id");

-- CreateIndex
CREATE INDEX "transfers_to_account_id_idx" ON "transfers"("to_account_id");

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาต: ยอดเป็นบวกเมื่อระบุ, ห้ามโอนเข้าบัญชีเดียวกัน และแถวที่ Post แล้วต้องมีข้อมูลครบ
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_amount_check"
  CHECK ("amount" IS NULL OR "amount" > 0);

ALTER TABLE "transfers" ADD CONSTRAINT "transfers_accounts_diff_check"
  CHECK ("from_account_id" <> "to_account_id");

ALTER TABLE "transfers" ADD CONSTRAINT "transfers_posted_check"
  CHECK (
    "posted_at" IS NULL
    OR (
      "amount" IS NOT NULL
      AND "transferred_on" IS NOT NULL
      AND "doc_number" IS NOT NULL
      AND "journal_entry_id" IS NOT NULL
    )
  );

-- ห้ามลบ/ล้างทุกกรณี แถวที่ Post แล้วแก้ไม่ได้ และห้ามเปลี่ยนตัวตนของแถว
CREATE OR REPLACE FUNCTION protect_transfers()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'transfers cannot be deleted';
  END IF;
  IF OLD.posted_at IS NOT NULL THEN
    RAISE EXCEPTION 'transfer % is posted and cannot be changed', OLD.id;
  END IF;
  IF NEW.id <> OLD.id
     OR NEW.maker_id <> OLD.maker_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'transfer % identity cannot change', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER transfers_protect
BEFORE UPDATE OR DELETE ON "transfers"
FOR EACH ROW EXECUTE FUNCTION protect_transfers();

CREATE TRIGGER transfers_no_truncate
BEFORE TRUNCATE ON "transfers"
FOR EACH STATEMENT EXECUTE FUNCTION protect_transfers();
