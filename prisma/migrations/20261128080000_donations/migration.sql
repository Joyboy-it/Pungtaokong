-- ผู้บริจาคและรายการบริจาค เช็คบริจาคใช้ตารางเช็คเดิม
CREATE TABLE "donors" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "donors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "donations" (
    "id" UUID NOT NULL,
    "donor_id" UUID,
    "amount" DECIMAL(18,2),
    "received_on" DATE,
    "method" TEXT,
    "financial_account_id" UUID,
    "purpose_id" UUID,
    "cheque_no" TEXT,
    "cheque_bank" TEXT,
    "cheque_date" DATE,
    "note" TEXT,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),
    CONSTRAINT "donations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "donations_doc_number_key" ON "donations"("doc_number");
CREATE UNIQUE INDEX "donations_journal_entry_id_key" ON "donations"("journal_entry_id");
CREATE INDEX "donations_donor_id_idx" ON "donations"("donor_id");
CREATE INDEX "donations_maker_id_idx" ON "donations"("maker_id");
CREATE INDEX "donations_purpose_id_idx" ON "donations"("purpose_id");

ALTER TABLE "donations" ADD CONSTRAINT "donations_donor_id_fkey" FOREIGN KEY ("donor_id") REFERENCES "donors"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "donations" ADD CONSTRAINT "donations_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "donations" ADD CONSTRAINT "donations_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "purposes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "donations" ADD CONSTRAINT "donations_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "donors" ADD CONSTRAINT "donors_name_check" CHECK (length(btrim("name")) > 0);

ALTER TABLE "donations" ADD CONSTRAINT "donations_values_check"
  CHECK (
    ("amount" IS NULL OR "amount" > 0)
    AND ("method" IS NULL OR "method" IN ('cash', 'transfer', 'cheque'))
    AND (
      "posted_at" IS NULL
      OR (
        "amount" IS NOT NULL
        AND "received_on" IS NOT NULL
        AND "method" IS NOT NULL
        AND "doc_number" IS NOT NULL
        AND "journal_entry_id" IS NOT NULL
        AND (
          ("method" = 'cheque' AND "cheque_no" IS NOT NULL AND "cheque_bank" IS NOT NULL AND "cheque_date" IS NOT NULL)
          OR ("method" <> 'cheque' AND "financial_account_id" IS NOT NULL)
        )
      )
    )
  );

ALTER TABLE "cheques" DROP CONSTRAINT "cheques_values_check";
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_values_check"
  CHECK ("source_type" IN ('auction_payment', 'donation') AND "amount" > 0);

CREATE OR REPLACE FUNCTION protect_donation_record()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION '% cannot be deleted', TG_TABLE_NAME;
  END IF;
  IF OLD.posted_at IS NOT NULL THEN
    RAISE EXCEPTION '% % is posted and cannot be changed', TG_TABLE_NAME, OLD.id;
  END IF;
  IF NEW.id <> OLD.id OR NEW.maker_id <> OLD.maker_id THEN
    RAISE EXCEPTION '% % identity cannot change', TG_TABLE_NAME, OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER donations_protect
BEFORE UPDATE OR DELETE ON "donations"
FOR EACH ROW EXECUTE FUNCTION protect_donation_record();

CREATE TRIGGER donations_no_truncate
BEFORE TRUNCATE ON "donations"
FOR EACH STATEMENT EXECUTE FUNCTION protect_donation_record();
