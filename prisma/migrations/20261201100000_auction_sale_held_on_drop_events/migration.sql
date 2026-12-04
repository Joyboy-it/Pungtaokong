-- เลิกใช้รอบประมูล: ย้ายวันที่ประมูลมาเก็บที่ยอดขายโดยตรง แล้วลบตาราง auction_events
-- วันที่ประมูลที่เคยอยู่ที่รอบ (auction_events.held_on) คัดลอกมาที่ auction_sales.held_on เฉพาะยอดขายปกติ (kind = 'sale')
-- ยอดขายยกมา (kind = 'opening') ใช้ as_of เหมือนเดิม

ALTER TABLE "auction_sales" ADD COLUMN "held_on" DATE;

-- trigger ห้ามแก้แถวที่ Post แล้ว จึงปิดเฉพาะช่วงคัดลอกวันที่ การคัดลอกนี้เพิ่มเฉพาะค่าวันที่
-- ไม่แตะจำนวนเงิน เลขเอกสาร รายการสินค้า หรือสมุดรายวัน
ALTER TABLE "auction_sales" DISABLE TRIGGER "auction_sales_protect";

UPDATE "auction_sales" AS s
SET "held_on" = e."held_on"
FROM "auction_events" AS e
WHERE e."id" = s."event_id";

ALTER TABLE "auction_sales" ENABLE TRIGGER "auction_sales_protect";

-- หยุดทันทีถ้ายอดขายปกติแถวใดยังไม่มีวันที่ (ข้อมูลไม่ครบ ห้ามตัดความเชื่อมโยงทิ้ง)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "auction_sales" WHERE "kind" = 'sale' AND "held_on" IS NULL) THEN
    RAISE EXCEPTION 'auction_sales has a sale without an auction date, nothing was removed';
  END IF;
END
$$;

ALTER TABLE "auction_sales" DROP CONSTRAINT "auction_sales_values_check";

DROP INDEX "auction_sales_event_id_idx";
ALTER TABLE "auction_sales" DROP CONSTRAINT "auction_sales_event_id_fkey";
ALTER TABLE "auction_sales" DROP COLUMN "event_id";

DROP TABLE "auction_events";

ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_values_check"
  CHECK (
    "kind" IN ('sale', 'opening')
    AND (
      (
        "kind" = 'sale'
        AND "settlement" IS NOT NULL
        AND "settlement" IN ('cash', 'installment')
        AND "held_on" IS NOT NULL
        AND "as_of" IS NULL
        AND "opening_amount" IS NULL
      )
      OR (
        "kind" = 'opening'
        AND "settlement" IS NULL
        AND "cash_account_id" IS NULL
        AND "cash_payment_id" IS NULL
        AND "held_on" IS NULL
        AND "as_of" IS NOT NULL
        AND "opening_amount" IS NOT NULL
        AND "opening_amount" > 0
      )
    )
    AND ("settlement" IS DISTINCT FROM 'cash' OR "cash_account_id" IS NOT NULL OR "posted_at" IS NULL)
    AND ("posted_at" IS NULL OR ("doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL))
  );
