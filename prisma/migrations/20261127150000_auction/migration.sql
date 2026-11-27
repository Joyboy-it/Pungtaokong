-- CreateTable
CREATE TABLE "auction_events" (
    "id" UUID NOT NULL,
    "doc_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "held_on" DATE NOT NULL,
    "place" TEXT,
    "responsible" TEXT,
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auction_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bidders" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "anonymized_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bidders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_sales" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'sale',
    "event_id" UUID,
    "bidder_id" UUID NOT NULL,
    "as_of" DATE,
    "opening_amount" DECIMAL(18,2),
    "due_on" DATE NOT NULL,
    "note" TEXT,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "auction_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_sale_items" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "price" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "auction_sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_payments" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "amount" DECIMAL(18,2),
    "paid_on" DATE,
    "method" TEXT,
    "financial_account_id" UUID,
    "cheque_no" TEXT,
    "cheque_bank" TEXT,
    "cheque_date" DATE,
    "note" TEXT,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "auction_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cheques" (
    "id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" UUID NOT NULL,
    "cheque_no" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "cheque_date" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cheques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cheque_clearings" (
    "id" UUID NOT NULL,
    "cheque_id" UUID NOT NULL,
    "financial_account_id" UUID NOT NULL,
    "cleared_on" DATE NOT NULL,
    "maker_id" UUID NOT NULL,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "cheque_clearings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_write_offs" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "auction_write_offs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auction_follow_ups" (
    "id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "promised_on" DATE,
    "assignee" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auction_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auction_events_doc_number_key" ON "auction_events"("doc_number");

-- CreateIndex
CREATE UNIQUE INDEX "bidders_code_key" ON "bidders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "auction_sales_doc_number_key" ON "auction_sales"("doc_number");

-- CreateIndex
CREATE UNIQUE INDEX "auction_sales_journal_entry_id_key" ON "auction_sales"("journal_entry_id");

-- CreateIndex
CREATE INDEX "auction_sales_event_id_idx" ON "auction_sales"("event_id");

-- CreateIndex
CREATE INDEX "auction_sales_bidder_id_idx" ON "auction_sales"("bidder_id");

-- CreateIndex
CREATE INDEX "auction_sales_maker_id_idx" ON "auction_sales"("maker_id");

-- CreateIndex
CREATE INDEX "auction_sale_items_sale_id_idx" ON "auction_sale_items"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "auction_payments_doc_number_key" ON "auction_payments"("doc_number");

-- CreateIndex
CREATE UNIQUE INDEX "auction_payments_journal_entry_id_key" ON "auction_payments"("journal_entry_id");

-- CreateIndex
CREATE INDEX "auction_payments_sale_id_idx" ON "auction_payments"("sale_id");

-- CreateIndex
CREATE INDEX "auction_payments_maker_id_idx" ON "auction_payments"("maker_id");

-- CreateIndex
CREATE UNIQUE INDEX "cheques_source_type_source_id_key" ON "cheques"("source_type", "source_id");

-- CreateIndex
CREATE UNIQUE INDEX "cheque_clearings_journal_entry_id_key" ON "cheque_clearings"("journal_entry_id");

-- CreateIndex
CREATE INDEX "cheque_clearings_cheque_id_idx" ON "cheque_clearings"("cheque_id");

-- CreateIndex
CREATE INDEX "cheque_clearings_maker_id_idx" ON "cheque_clearings"("maker_id");

-- CreateIndex
CREATE UNIQUE INDEX "auction_write_offs_doc_number_key" ON "auction_write_offs"("doc_number");

-- CreateIndex
CREATE UNIQUE INDEX "auction_write_offs_journal_entry_id_key" ON "auction_write_offs"("journal_entry_id");

-- CreateIndex
CREATE INDEX "auction_write_offs_sale_id_idx" ON "auction_write_offs"("sale_id");

-- CreateIndex
CREATE INDEX "auction_write_offs_maker_id_idx" ON "auction_write_offs"("maker_id");

-- CreateIndex
CREATE INDEX "auction_follow_ups_sale_id_idx" ON "auction_follow_ups"("sale_id");

-- AddForeignKey
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "auction_events"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_bidder_id_fkey" FOREIGN KEY ("bidder_id") REFERENCES "bidders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "auction_sales"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_payments" ADD CONSTRAINT "auction_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "auction_sales"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_payments" ADD CONSTRAINT "auction_payments_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_payments" ADD CONSTRAINT "auction_payments_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cheque_clearings" ADD CONSTRAINT "cheque_clearings_cheque_id_fkey" FOREIGN KEY ("cheque_id") REFERENCES "cheques"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cheque_clearings" ADD CONSTRAINT "cheque_clearings_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cheque_clearings" ADD CONSTRAINT "cheque_clearings_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_write_offs" ADD CONSTRAINT "auction_write_offs_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "auction_sales"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_write_offs" ADD CONSTRAINT "auction_write_offs_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "auction_follow_ups" ADD CONSTRAINT "auction_follow_ups_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "auction_sales"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ค่าที่อนุญาตและความครบของแถว (ร่างกรอกไม่ครบได้ แต่แถวที่ Post แล้วต้องครบ)
ALTER TABLE "bidders" ADD CONSTRAINT "bidders_values_check"
  CHECK ("kind" IN ('person', 'company') AND length(btrim("name")) > 0);

ALTER TABLE "auction_events" ADD CONSTRAINT "auction_events_values_check"
  CHECK (length(btrim("name")) > 0);

ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_values_check"
  CHECK (
    "kind" IN ('sale', 'opening')
    AND (
      ("kind" = 'sale' AND "event_id" IS NOT NULL AND "as_of" IS NULL AND "opening_amount" IS NULL)
      OR ("kind" = 'opening' AND "event_id" IS NULL AND "as_of" IS NOT NULL AND "opening_amount" IS NOT NULL AND "opening_amount" > 0)
    )
    AND ("posted_at" IS NULL OR ("doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL))
  );

ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_price_check" CHECK ("price" > 0);

ALTER TABLE "auction_payments" ADD CONSTRAINT "auction_payments_values_check"
  CHECK (
    ("amount" IS NULL OR "amount" > 0)
    AND ("method" IS NULL OR "method" IN ('cash', 'transfer', 'cheque'))
    AND (
      "posted_at" IS NULL
      OR (
        "amount" IS NOT NULL
        AND "paid_on" IS NOT NULL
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

ALTER TABLE "cheques" ADD CONSTRAINT "cheques_values_check"
  CHECK ("source_type" = 'auction_payment' AND "amount" > 0);

ALTER TABLE "cheque_clearings" ADD CONSTRAINT "cheque_clearings_values_check"
  CHECK ("posted_at" IS NULL OR "journal_entry_id" IS NOT NULL);

ALTER TABLE "auction_write_offs" ADD CONSTRAINT "auction_write_offs_values_check"
  CHECK (
    "amount" > 0
    AND length(btrim("reason")) > 0
    AND ("posted_at" IS NULL OR ("doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL))
  );

ALTER TABLE "auction_follow_ups" ADD CONSTRAINT "auction_follow_ups_note_check" CHECK (length(btrim("note")) > 0);

-- ห้ามลบ/ล้างทุกกรณี (รอบประมูลและผู้ประมูลยังแก้ข้อมูลได้ตามปกติ)
CREATE OR REPLACE FUNCTION protect_auction_master()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION '% cannot be deleted', TG_TABLE_NAME;
  END IF;
  IF NEW.id <> OLD.id OR NEW.created_by <> OLD.created_by THEN
    RAISE EXCEPTION '% identity cannot change', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER auction_events_protect
BEFORE UPDATE OR DELETE ON "auction_events"
FOR EACH ROW EXECUTE FUNCTION protect_auction_master();

CREATE TRIGGER auction_events_no_truncate
BEFORE TRUNCATE ON "auction_events"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_master();

CREATE TRIGGER bidders_protect
BEFORE UPDATE OR DELETE ON "bidders"
FOR EACH ROW EXECUTE FUNCTION protect_auction_master();

CREATE TRIGGER bidders_no_truncate
BEFORE TRUNCATE ON "bidders"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_master();

-- รายการการเงินของประมูล (ยอดขาย รับชำระ เรียกเก็บเช็ค หนี้สูญ): ห้ามลบ/ล้าง และแถวที่ Post แล้ว (posted_at ไม่ว่าง) แก้ไม่ได้
CREATE OR REPLACE FUNCTION protect_auction_record()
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

CREATE TRIGGER auction_sales_protect
BEFORE UPDATE OR DELETE ON "auction_sales"
FOR EACH ROW EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER auction_sales_no_truncate
BEFORE TRUNCATE ON "auction_sales"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER auction_payments_protect
BEFORE UPDATE OR DELETE ON "auction_payments"
FOR EACH ROW EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER auction_payments_no_truncate
BEFORE TRUNCATE ON "auction_payments"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER cheque_clearings_protect
BEFORE UPDATE OR DELETE ON "cheque_clearings"
FOR EACH ROW EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER cheque_clearings_no_truncate
BEFORE TRUNCATE ON "cheque_clearings"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER auction_write_offs_protect
BEFORE UPDATE OR DELETE ON "auction_write_offs"
FOR EACH ROW EXECUTE FUNCTION protect_auction_record();

CREATE TRIGGER auction_write_offs_no_truncate
BEFORE TRUNCATE ON "auction_write_offs"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_record();

-- รายการสินค้าของยอดขายที่ Post แล้ว เพิ่ม แก้ ลบไม่ได้ (ร่างยังแก้ได้) และห้ามล้างทั้งตาราง
CREATE OR REPLACE FUNCTION protect_auction_sale_items()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_id uuid;
  parent_posted timestamptz;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'auction_sale_items cannot be truncated';
  END IF;
  IF TG_OP = 'INSERT' THEN
    parent_id := NEW.sale_id;
  ELSE
    parent_id := OLD.sale_id;
  END IF;
  SELECT posted_at INTO parent_posted FROM auction_sales WHERE id = parent_id;
  IF parent_posted IS NOT NULL THEN
    RAISE EXCEPTION 'items of a posted auction sale cannot be changed';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER auction_sale_items_protect
BEFORE INSERT OR UPDATE OR DELETE ON "auction_sale_items"
FOR EACH ROW EXECUTE FUNCTION protect_auction_sale_items();

CREATE TRIGGER auction_sale_items_no_truncate
BEFORE TRUNCATE ON "auction_sale_items"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_sale_items();

-- เช็คและบันทึกการติดตาม: เพิ่มได้อย่างเดียว แก้ ลบ ล้างไม่ได้
CREATE OR REPLACE FUNCTION protect_auction_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER cheques_append_only
BEFORE UPDATE OR DELETE ON "cheques"
FOR EACH ROW EXECUTE FUNCTION protect_auction_append_only();

CREATE TRIGGER cheques_no_truncate
BEFORE TRUNCATE ON "cheques"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_append_only();

CREATE TRIGGER auction_follow_ups_append_only
BEFORE UPDATE OR DELETE ON "auction_follow_ups"
FOR EACH ROW EXECUTE FUNCTION protect_auction_append_only();

CREATE TRIGGER auction_follow_ups_no_truncate
BEFORE TRUNCATE ON "auction_follow_ups"
FOR EACH STATEMENT EXECUTE FUNCTION protect_auction_append_only();
