-- สินค้าบนหน้าเว็บสาธารณะ แยกจากคลังสินค้าประมูลภายใน (auction_products)
-- ใช้ระบบเผยแพร่สองคน (ADR 0009) และฉบับแก้ไขทับฉบับแสดงอยู่ (ADR 0012)

-- CreateTable
CREATE TABLE "site_products" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sku" TEXT,
    "category" TEXT,
    "price" DECIMAL(18,2) NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "availability" TEXT NOT NULL DEFAULT 'in_stock',
    "is_new" BOOLEAN NOT NULL DEFAULT true,
    "cover_media_id" UUID,
    "gallery_media_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draft" JSONB,
    "draft_author_id" UUID,
    "draft_updated_at" TIMESTAMPTZ(6),

    CONSTRAINT "site_products_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_products_slug_key" ON "site_products"("slug");

-- CreateIndex
CREATE INDEX "site_products_status_sort_order_idx" ON "site_products"("status", "sort_order");

-- CreateIndex
CREATE INDEX "site_products_status_is_new_sort_order_idx" ON "site_products"("status", "is_new", "sort_order");

-- สถานะที่ใช้ได้ กฎสองคน ฉบับแก้ไข และความถูกต้องของราคาและสถานะสินค้า
ALTER TABLE "site_products" ADD CONSTRAINT "site_products_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));

ALTER TABLE "site_products" ADD CONSTRAINT "site_products_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));

ALTER TABLE "site_products" ADD CONSTRAINT "site_products_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

ALTER TABLE "site_products" ADD CONSTRAINT "site_products_availability_check"
  CHECK ("availability" IN ('in_stock', 'out_of_stock'));

ALTER TABLE "site_products" ADD CONSTRAINT "site_products_price_check"
  CHECK ("price" >= 0);
