-- CreateTable
CREATE TABLE "reversals" (
    "id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "entry_id" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "reversal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "reversals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reversals_reversal_entry_id_key" ON "reversals"("reversal_entry_id");

-- CreateIndex
CREATE INDEX "reversals_source_type_source_id_idx" ON "reversals"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "reversals_entry_id_idx" ON "reversals"("entry_id");

-- AddForeignKey
ALTER TABLE "reversals" ADD CONSTRAINT "reversals_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reversals" ADD CONSTRAINT "reversals_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาต: ยอดเป็นบวก มีเหตุผล และแถวที่ Post แล้วต้องมีเลขที่และรายการกลับครบ
ALTER TABLE "reversals" ADD CONSTRAINT "reversals_values_check"
  CHECK (
    "amount" > 0
    AND length(btrim("reason")) > 0
    AND (
      "posted_at" IS NULL
      OR ("doc_number" IS NOT NULL AND "reversal_entry_id" IS NOT NULL)
    )
  );

-- ห้ามลบ/ล้างทุกกรณี และแถวที่ Post แล้วแก้ไม่ได้
CREATE OR REPLACE FUNCTION protect_reversals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'reversals cannot be deleted';
  END IF;
  IF OLD.posted_at IS NOT NULL THEN
    RAISE EXCEPTION 'reversal % is posted and cannot be changed', OLD.id;
  END IF;
  IF NEW.id <> OLD.id
     OR NEW.source_type <> OLD.source_type
     OR NEW.source_id <> OLD.source_id
     OR NEW.entry_id <> OLD.entry_id
     OR NEW.maker_id <> OLD.maker_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'reversal % identity cannot change', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reversals_protect
BEFORE UPDATE OR DELETE ON "reversals"
FOR EACH ROW EXECUTE FUNCTION protect_reversals();

CREATE TRIGGER reversals_no_truncate
BEFORE TRUNCATE ON "reversals"
FOR EACH STATEMENT EXECUTE FUNCTION protect_reversals();
