-- อัลบั้มภาพและวิดีโอกิจกรรมบนหน้าเว็บสาธารณะ (ADR 0019)
-- ใช้ระบบเผยแพร่สองคน (ADR 0009) และฉบับแก้ไขทับฉบับแสดงอยู่ (ADR 0012)

-- CreateTable
CREATE TABLE "site_albums" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "event_date" DATE NOT NULL,
    "category" TEXT,
    "location" TEXT,
    "summary" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "cover_media_id" UUID,
    "items" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "media_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "featured" BOOLEAN NOT NULL DEFAULT false,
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

    CONSTRAINT "site_albums_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_albums_slug_key" ON "site_albums"("slug");

-- CreateIndex
CREATE INDEX "site_albums_status_event_date_idx" ON "site_albums"("status", "event_date");

-- CreateIndex
CREATE INDEX "site_albums_status_featured_sort_order_idx" ON "site_albums"("status", "featured", "sort_order");

-- CreateIndex
CREATE INDEX "site_albums_media_ids_idx" ON "site_albums" USING GIN ("media_ids");

-- สถานะที่ใช้ได้ กฎสองคน และความถูกต้องของฉบับแก้ไข
ALTER TABLE "site_albums" ADD CONSTRAINT "site_albums_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));

ALTER TABLE "site_albums" ADD CONSTRAINT "site_albums_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));

ALTER TABLE "site_albums" ADD CONSTRAINT "site_albums_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));
