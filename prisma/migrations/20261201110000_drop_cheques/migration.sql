-- มูลนิธิไม่รับและไม่จ่ายด้วยเช็ค ไม่มีแถวเช็คให้ย้าย
-- ถ้าพบแถวเช็ค ยอดบัญชี 1030 หรือคดีเรียกเก็บ ให้หยุด ไม่ลบเงียบ

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "cheques")
    OR EXISTS (SELECT 1 FROM "cheque_clearings")
    OR EXISTS (SELECT 1 FROM "auction_payments" WHERE "method" = 'cheque')
    OR EXISTS (SELECT 1 FROM "donations" WHERE "method" = 'cheque')
    OR EXISTS (SELECT 1 FROM "expenses" WHERE "method" = 'cheque')
    OR EXISTS (
      SELECT 1 FROM "journal_lines" jl
      JOIN "accounts" a ON a."id" = jl."account_id"
      WHERE a."code" = '1030'
    )
    OR EXISTS (SELECT 1 FROM "approval_cases" WHERE "record_type" = 'cheque_clearing')
  THEN
    RAISE EXCEPTION 'cheque rows exist; refusing to drop cheque support';
  END IF;
END $$;

ALTER TABLE "auction_payments" DROP CONSTRAINT "auction_payments_values_check";
ALTER TABLE "donations" DROP CONSTRAINT "donations_values_check";
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_values_check";

ALTER TABLE "auction_payments" DROP COLUMN "cheque_no", DROP COLUMN "cheque_bank", DROP COLUMN "cheque_date";
ALTER TABLE "donations" DROP COLUMN "cheque_no", DROP COLUMN "cheque_bank", DROP COLUMN "cheque_date";
ALTER TABLE "expenses" DROP COLUMN "cheque_no", DROP COLUMN "cheque_date";

ALTER TABLE "auction_payments" ADD CONSTRAINT "auction_payments_values_check"
  CHECK (
    ("amount" IS NULL OR "amount" > 0)
    AND ("method" IS NULL OR "method" IN ('cash', 'transfer'))
    AND (
      "posted_at" IS NULL
      OR (
        "amount" IS NOT NULL
        AND "paid_on" IS NOT NULL
        AND "method" IS NOT NULL
        AND "doc_number" IS NOT NULL
        AND "journal_entry_id" IS NOT NULL
        AND "financial_account_id" IS NOT NULL
      )
    )
  );

ALTER TABLE "donations" ADD CONSTRAINT "donations_values_check"
  CHECK (
    ("amount" IS NULL OR "amount" > 0)
    AND ("method" IS NULL OR "method" IN ('cash', 'transfer'))
    AND (
      "posted_at" IS NULL
      OR (
        "amount" IS NOT NULL
        AND "received_on" IS NOT NULL
        AND "method" IS NOT NULL
        AND "doc_number" IS NOT NULL
        AND "journal_entry_id" IS NOT NULL
        AND (
          ("method" = 'cash')
          OR ("method" = 'transfer' AND "financial_account_id" IS NOT NULL)
        )
      )
    )
  );

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_values_check"
  CHECK (
    ("method" IS NULL OR "method" IN ('cash', 'transfer'))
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

DROP TABLE "cheque_clearings";
DROP TABLE "cheques";

DELETE FROM "accounts" a
WHERE a."key" = 'CHEQUE_PENDING'
  AND a."code" = '1030'
  AND NOT EXISTS (SELECT 1 FROM "journal_lines" jl WHERE jl."account_id" = a."id");
