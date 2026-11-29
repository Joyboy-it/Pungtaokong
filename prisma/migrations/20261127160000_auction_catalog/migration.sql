-- คลังสินค้าประมูล และช่องว่างของรายการขาย (จำนวน ต้นทุน วิธีรับเงินสดหรือผ่อน)
CREATE TABLE "auction_products" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "sale_price" DECIMAL(18,2) NOT NULL,
    "cost" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "stock_qty" INTEGER NOT NULL DEFAULT 0,
    "unit" TEXT NOT NULL DEFAULT 'ชุด',
    "status" TEXT NOT NULL DEFAULT 'active',
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auction_products_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "auction_products_code_key" ON "auction_products"("code");

ALTER TABLE "auction_sales" ADD COLUMN "settlement" TEXT;
ALTER TABLE "auction_sales" ADD COLUMN "cash_account_id" UUID;
ALTER TABLE "auction_sales" ADD COLUMN "cash_payment_id" UUID;

-- ยอดขายที่บันทึกไว้ก่อนหน้านี้เป็นการรับทีหลัง (ผ่อน) ไม่ใช่เงินสดเต็มจำนวน
UPDATE "auction_sales" SET "settlement" = 'installment' WHERE "kind" = 'sale';

ALTER TABLE "auction_sale_items" ADD COLUMN "product_id" UUID;
ALTER TABLE "auction_sale_items" ADD COLUMN "location" TEXT;
ALTER TABLE "auction_sale_items" ADD COLUMN "unit" TEXT;
ALTER TABLE "auction_sale_items" ADD COLUMN "note" TEXT;
ALTER TABLE "auction_sale_items" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "auction_sale_items" ADD COLUMN "cost" DECIMAL(18,2) NOT NULL DEFAULT 0;

CREATE INDEX "auction_sale_items_product_id_idx" ON "auction_sale_items"("product_id");
CREATE UNIQUE INDEX "auction_sales_cash_payment_id_key" ON "auction_sales"("cash_payment_id");

ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_cash_payment_id_fkey" FOREIGN KEY ("cash_payment_id") REFERENCES "auction_payments"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "auction_products"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "auction_products" ADD CONSTRAINT "auction_products_values_check"
  CHECK (
    length(btrim("code")) > 0
    AND length(btrim("name")) > 0
    AND length(btrim("unit")) > 0
    AND "sale_price" >= 0
    AND "cost" >= 0
    AND "stock_qty" >= 0
    AND "status" IN ('active', 'inactive')
  );

ALTER TABLE "auction_sales" DROP CONSTRAINT "auction_sales_values_check";
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_values_check"
  CHECK (
    "kind" IN ('sale', 'opening')
    AND (
      ("kind" = 'sale' AND "event_id" IS NOT NULL AND "as_of" IS NULL AND "opening_amount" IS NULL AND "settlement" IN ('cash', 'installment'))
      OR ("kind" = 'opening' AND "event_id" IS NULL AND "as_of" IS NOT NULL AND "opening_amount" IS NOT NULL AND "opening_amount" > 0 AND "settlement" IS NULL AND "cash_account_id" IS NULL AND "cash_payment_id" IS NULL)
    )
    AND ("settlement" IS DISTINCT FROM 'cash' OR "cash_account_id" IS NOT NULL OR "posted_at" IS NULL)
    AND ("posted_at" IS NULL OR ("doc_number" IS NOT NULL AND "journal_entry_id" IS NOT NULL))
  );

ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_quantity_check" CHECK ("quantity" >= 1);
ALTER TABLE "auction_sale_items" ADD CONSTRAINT "auction_sale_items_cost_check" CHECK ("cost" >= 0);
