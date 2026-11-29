-- บริจาคเงินสดไม่ผูกบัญชีเงินสดตอนบันทึก ยอดไปอยู่เงินสดรวม แล้วค่อยชนยอดทีหลัง
-- โอนยังต้องระบุบัญชีธนาคาร เช็คยังต้องมีเลขที่ ธนาคาร และวันที่บนเช็ค

ALTER TABLE "donations" DROP CONSTRAINT "donations_values_check";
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
          OR ("method" = 'cash')
          OR ("method" = 'transfer' AND "financial_account_id" IS NOT NULL)
        )
      )
    )
  );
