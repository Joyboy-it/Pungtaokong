-- ฉบับแก้ไขของรายการที่แสดงอยู่ (ADR 0012)
-- คอลัมน์เนื้อหาของแถวที่ status = 'published' ยังเป็นฉบับที่แสดงอยู่ ฉบับแก้ไขเก็บแยกใน draft
-- draft = ค่าฟอร์มที่ตรวจแล้ว, draft_author_id = ผู้แก้ล่าสุดของฉบับแก้ไข (ผู้เผยแพร่ต้องไม่ใช่คนนี้)

-- AlterTable
ALTER TABLE "site_projects" ADD COLUMN "draft" JSONB, ADD COLUMN "draft_author_id" UUID, ADD COLUMN "draft_updated_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "site_news" ADD COLUMN "draft" JSONB, ADD COLUMN "draft_author_id" UUID, ADD COLUMN "draft_updated_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "site_testimonials" ADD COLUMN "draft" JSONB, ADD COLUMN "draft_author_id" UUID, ADD COLUMN "draft_updated_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "site_sponsors" ADD COLUMN "draft" JSONB, ADD COLUMN "draft_author_id" UUID, ADD COLUMN "draft_updated_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "site_announcements" ADD COLUMN "draft" JSONB, ADD COLUMN "draft_author_id" UUID, ADD COLUMN "draft_updated_at" TIMESTAMPTZ(6);

-- ฉบับแก้ไขกับผู้แก้ต้องมาคู่กัน และมีได้เฉพาะรายการที่แสดงอยู่
ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

ALTER TABLE "site_news" ADD CONSTRAINT "site_news_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

ALTER TABLE "site_testimonials" ADD CONSTRAINT "site_testimonials_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

ALTER TABLE "site_sponsors" ADD CONSTRAINT "site_sponsors_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));

ALTER TABLE "site_announcements" ADD CONSTRAINT "site_announcements_draft_check"
  CHECK (("draft" IS NULL) = ("draft_author_id" IS NULL) AND ("draft" IS NULL OR "status" = 'published'));
