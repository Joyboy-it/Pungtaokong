-- ทะเบียนสมาชิก ทะเบียนรหัสสมาชิก และการจำหน่ายรหัส (ADR 0018)
CREATE TABLE "members" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "note" TEXT,
    "photo_key" TEXT,
    "photo_mime" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_codes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "lock_note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "member_code_sales" (
    "id" UUID NOT NULL,
    "member_id" UUID,
    "code_id" UUID,
    "member_name" TEXT,
    "code_text" TEXT,
    "amount" DECIMAL(18,2),
    "received_on" DATE,
    "method" TEXT,
    "financial_account_id" UUID,
    "note" TEXT,
    "maker_id" UUID NOT NULL,
    "doc_number" TEXT,
    "journal_entry_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(6),

    CONSTRAINT "member_code_sales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "member_codes_code_key" ON "member_codes"("code");
CREATE UNIQUE INDEX "member_code_sales_doc_number_key" ON "member_code_sales"("doc_number");
CREATE UNIQUE INDEX "member_code_sales_journal_entry_id_key" ON "member_code_sales"("journal_entry_id");
CREATE INDEX "member_code_sales_member_id_idx" ON "member_code_sales"("member_id");
CREATE INDEX "member_code_sales_code_id_idx" ON "member_code_sales"("code_id");
CREATE INDEX "member_code_sales_maker_id_idx" ON "member_code_sales"("maker_id");

ALTER TABLE "member_code_sales" ADD CONSTRAINT "member_code_sales_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "member_code_sales" ADD CONSTRAINT "member_code_sales_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "member_codes"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "member_code_sales" ADD CONSTRAINT "member_code_sales_financial_account_id_fkey" FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "member_code_sales" ADD CONSTRAINT "member_code_sales_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "members" ADD CONSTRAINT "members_name_check" CHECK (length(btrim("name")) > 0);

-- มีรูปต้องมีทั้ง key และชนิดไฟล์ ไม่มีรูปต้องว่างทั้งคู่ และรับเฉพาะ JPEG/PNG
ALTER TABLE "members" ADD CONSTRAINT "members_photo_check"
  CHECK (
    ("photo_key" IS NULL AND "photo_mime" IS NULL)
    OR ("photo_key" IS NOT NULL AND "photo_mime" IN ('image/jpeg', 'image/png'))
  );

-- รหัสเป็นเลขล้วน 1-8 หลัก เก็บเป็นข้อความเพื่อให้เลข 0 นำหน้าไม่หาย
ALTER TABLE "member_codes" ADD CONSTRAINT "member_codes_code_check" CHECK ("code" ~ '^[0-9]{1,8}$');

ALTER TABLE "member_code_sales" ADD CONSTRAINT "member_code_sales_values_check"
  CHECK (
    ("amount" IS NULL OR "amount" > 0)
    AND ("method" IS NULL OR "method" IN ('cash', 'transfer'))
    AND (
      "posted_at" IS NULL
      OR (
        "member_id" IS NOT NULL
        AND "code_id" IS NOT NULL
        AND "member_name" IS NOT NULL
        AND "code_text" IS NOT NULL
        AND "amount" IS NOT NULL
        AND "received_on" IS NOT NULL
        AND "method" IS NOT NULL
        AND "doc_number" IS NOT NULL
        AND "journal_entry_id" IS NOT NULL
        AND ("method" = 'cash' OR "financial_account_id" IS NOT NULL)
      )
    )
  );

-- แถวที่ Post แล้วแก้ไม่ได้ ทุกแถวลบไม่ได้
CREATE FUNCTION protect_member_code_sale()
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

CREATE TRIGGER member_code_sales_protect
BEFORE UPDATE OR DELETE ON "member_code_sales"
FOR EACH ROW EXECUTE FUNCTION protect_member_code_sale();

CREATE TRIGGER member_code_sales_no_truncate
BEFORE TRUNCATE ON "member_code_sales"
FOR EACH STATEMENT EXECUTE FUNCTION protect_member_code_sale();

-- รหัสลบไม่ได้ และเปลี่ยนตัวเลขไม่ได้เมื่อมียอดขายอ้างอิง
CREATE FUNCTION protect_member_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION '% cannot be deleted', TG_TABLE_NAME;
  END IF;
  IF NEW.id <> OLD.id THEN
    RAISE EXCEPTION '% % identity cannot change', TG_TABLE_NAME, OLD.id;
  END IF;
  IF NEW.code <> OLD.code AND EXISTS (SELECT 1 FROM member_code_sales WHERE code_id = OLD.id) THEN
    RAISE EXCEPTION 'member code % has a sale and cannot be renumbered', OLD.code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER member_codes_protect
BEFORE UPDATE OR DELETE ON "member_codes"
FOR EACH ROW EXECUTE FUNCTION protect_member_code();

CREATE TRIGGER member_codes_no_truncate
BEFORE TRUNCATE ON "member_codes"
FOR EACH STATEMENT EXECUTE FUNCTION protect_member_code();
