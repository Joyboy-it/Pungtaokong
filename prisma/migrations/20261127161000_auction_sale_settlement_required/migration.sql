-- CHECK ถือว่า NULL ผ่านได้ จึงต้องบังคับว่ายอดขายปกติมีวิธีรับเงินเสมอ
ALTER TABLE "auction_sales" DROP CONSTRAINT "auction_sales_values_check";
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_values_check"
  CHECK (
    "kind" IN ('sale', 'opening')
    AND (
      (
        "kind" = 'sale'
        AND "settlement" IS NOT NULL
        AND "settlement" IN ('cash', 'installment')
        AND "event_id" IS NOT NULL
        AND "as_of" IS NULL
        AND "opening_amount" IS NULL
      )
      OR (
        "kind" = 'opening'
        AND "settlement" IS NULL
        AND "cash_account_id" IS NULL
        AND "cash_payment_id" IS NULL
        AND "event_id" IS NULL
        AND "as_of" IS NOT NULL
        AND "opening_amount" IS NOT NULL
        AND "opening_amount" > 0
      )
    )
    AND ("settlement" IS DISTINCT FROM 'cash' OR "cash_account_id" IS NOT NULL OR "posted_at" IS NULL)
    AND ("posted_at" IS NULL OR ("doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL))
  );
