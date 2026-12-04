-- หนังสือ/วารสาร (ADR 0015): site_books, site_book_uploads, site_book_upload_pages

-- CreateTable
CREATE TABLE "site_books" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "issue_date" DATE NOT NULL,
    "upload_id" UUID NOT NULL,
    "page_media_ids" UUID[],
    "thumb_media_ids" UUID[],
    "page_width" INTEGER NOT NULL,
    "page_height" INTEGER NOT NULL,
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

    CONSTRAINT "site_books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_book_uploads" (
    "id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "page_count" INTEGER NOT NULL,
    "page_width" INTEGER NOT NULL,
    "page_height" INTEGER NOT NULL,
    "source_storage_key" TEXT,
    "source_bytes_received" INTEGER NOT NULL DEFAULT 0,
    "source_sha256" TEXT,
    "status" TEXT NOT NULL DEFAULT 'uploading',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "attached_at" TIMESTAMPTZ(6),

    CONSTRAINT "site_book_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_book_upload_pages" (
    "upload_id" UUID NOT NULL,
    "page_no" INTEGER NOT NULL,
    "media_id" UUID NOT NULL,
    "thumb_media_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_book_upload_pages_pkey" PRIMARY KEY ("upload_id","page_no")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_books_slug_key" ON "site_books"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "site_books_upload_id_key" ON "site_books"("upload_id");

-- CreateIndex
CREATE INDEX "site_books_status_issue_date_idx" ON "site_books"("status", "issue_date");

-- CreateIndex
CREATE INDEX "site_books_page_media_ids_idx" ON "site_books" USING GIN ("page_media_ids");

-- CreateIndex
CREATE INDEX "site_books_thumb_media_ids_idx" ON "site_books" USING GIN ("thumb_media_ids");

-- CreateIndex
CREATE UNIQUE INDEX "site_book_uploads_source_storage_key_key" ON "site_book_uploads"("source_storage_key");

-- CreateIndex
CREATE INDEX "site_book_uploads_created_by_fingerprint_status_idx" ON "site_book_uploads"("created_by", "fingerprint", "status");

-- CreateIndex
CREATE INDEX "site_book_uploads_status_updated_at_idx" ON "site_book_uploads"("status", "updated_at");

-- AddForeignKey
ALTER TABLE "site_book_upload_pages" ADD CONSTRAINT "site_book_upload_pages_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "site_book_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- กฎเนื้อหาเว็บ (เหมือน site_news): สถานะ ผู้เผยแพร่ต้องไม่ใช่ผู้แก้ล่าสุด ฉบับแก้ไขมีได้เฉพาะรายการที่แสดงอยู่ (ADR 0009, 0012)
ALTER TABLE "site_books" ADD CONSTRAINT "site_books_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));
ALTER TABLE "site_books" ADD CONSTRAINT "site_books_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));
ALTER TABLE "site_books" ADD CONSTRAINT "site_books_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

-- หน้าหนังสือ: 1-1000 หน้า ภาพเต็มและภาพย่อจำนวนเท่ากัน ขนาดภาพเป็นบวก
ALTER TABLE "site_books" ADD CONSTRAINT "site_books_pages_check"
  CHECK (
    "page_media_ids" IS NOT NULL AND "thumb_media_ids" IS NOT NULL
    AND cardinality("page_media_ids") BETWEEN 1 AND 1000
    AND cardinality("page_media_ids") = cardinality("thumb_media_ids")
  );
ALTER TABLE "site_books" ADD CONSTRAINT "site_books_size_check"
  CHECK ("page_width" > 0 AND "page_height" > 0);

-- งานอัปโหลด: สถานะ จำนวนหน้า 1-1000 ขนาดต้นฉบับไม่เกิน 1 GB และไบต์ที่รับแล้วต้องไม่เกินขนาดไฟล์
ALTER TABLE "site_book_uploads" ADD CONSTRAINT "site_book_uploads_status_check"
  CHECK ("status" IN ('uploading', 'complete', 'cancelled', 'purged'));
ALTER TABLE "site_book_uploads" ADD CONSTRAINT "site_book_uploads_page_count_check"
  CHECK ("page_count" BETWEEN 1 AND 1000);
ALTER TABLE "site_book_uploads" ADD CONSTRAINT "site_book_uploads_size_check"
  CHECK ("file_size" BETWEEN 1 AND 1073741824 AND "page_width" > 0 AND "page_height" > 0);
ALTER TABLE "site_book_uploads" ADD CONSTRAINT "site_book_uploads_received_check"
  CHECK ("source_bytes_received" BETWEEN 0 AND "file_size");

ALTER TABLE "site_book_upload_pages" ADD CONSTRAINT "site_book_upload_pages_page_no_check"
  CHECK ("page_no" BETWEEN 1 AND 1000);
