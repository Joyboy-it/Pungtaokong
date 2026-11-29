node.exe : npm warn Unknown env config "devdir". This will stop working in the next major version of npm. See `npm 
At line:1 char:1
+ & "C:\Program Files\nodejs/node.exe" "C:\Users\DELL Latitude 7420\App ...
+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (npm warn Unknow...config options.:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 

-- CreateTable
CREATE TABLE "site_projects" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "project_state" TEXT NOT NULL DEFAULT 'ongoing',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "cover_media_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_news" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "news_date" DATE NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "cover_media_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_news_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_testimonials" (
    "id" UUID NOT NULL,
    "quote" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    "consent_note" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_testimonials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_sponsors" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "link_url" TEXT,
    "logo_media_id" UUID,
    "show_from" TIMESTAMPTZ(6),
    "show_until" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_sponsors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_announcements" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "contact" TEXT,
    "image_media_id" UUID,
    "show_from" TIMESTAMPTZ(6),
    "show_until" TIMESTAMPTZ(6),
    "reject_reason" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB,
    "draft" JSONB,
    "author_id" UUID NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_media" (
    "id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_projects_slug_key" ON "site_projects"("slug");

-- CreateIndex
CREATE INDEX "site_projects_status_sort_order_idx" ON "site_projects"("status", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "site_news_slug_key" ON "site_news"("slug");

-- CreateIndex
CREATE INDEX "site_news_status_news_date_idx" ON "site_news"("status", "news_date");

-- CreateIndex
CREATE INDEX "site_testimonials_status_sort_order_idx" ON "site_testimonials"("status", "sort_order");

-- CreateIndex
CREATE INDEX "site_sponsors_status_sort_order_idx" ON "site_sponsors"("status", "sort_order");

-- CreateIndex
CREATE INDEX "site_announcements_status_created_at_idx" ON "site_announcements"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "site_settings_key_key" ON "site_settings"("key");

-- CreateIndex
CREATE UNIQUE INDEX "site_media_storage_key_key" ON "site_media"("storage_key");


-- สถานะที่ใช้ได้ และกฎ "คนที่แก้ล่าสุดเผยแพร่ของนั้นเองไม่ได้" (ADR 0009)
ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));
ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));
ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_progress_check"
  CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "site_projects" ADD CONSTRAINT "site_projects_state_check"
  CHECK ("project_state" IN ('ongoing', 'done'));

ALTER TABLE "site_news" ADD CONSTRAINT "site_news_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));
ALTER TABLE "site_news" ADD CONSTRAINT "site_news_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));

ALTER TABLE "site_testimonials" ADD CONSTRAINT "site_testimonials_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));
ALTER TABLE "site_testimonials" ADD CONSTRAINT "site_testimonials_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));

ALTER TABLE "site_sponsors" ADD CONSTRAINT "site_sponsors_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived'));
ALTER TABLE "site_sponsors" ADD CONSTRAINT "site_sponsors_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));
ALTER TABLE "site_sponsors" ADD CONSTRAINT "site_sponsors_window_check"
  CHECK ("show_from" IS NULL OR "show_until" IS NULL OR "show_from" <= "show_until");

ALTER TABLE "site_announcements" ADD CONSTRAINT "site_announcements_status_check"
  CHECK ("status" IN ('draft', 'published', 'archived', 'rejected'));
ALTER TABLE "site_announcements" ADD CONSTRAINT "site_announcements_publisher_check"
  CHECK ("status" <> 'published' OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));
ALTER TABLE "site_announcements" ADD CONSTRAINT "site_announcements_reject_check"
  CHECK ("status" <> 'rejected' OR ("reject_reason" IS NOT NULL AND length(btrim("reject_reason")) > 0));
ALTER TABLE "site_announcements" ADD CONSTRAINT "site_announcements_window_check"
  CHECK ("show_from" IS NULL OR "show_until" IS NULL OR "show_from" <= "show_until");

-- ค่าตั้งหน้าเว็บ: ต้องมีฉบับร่างค้างอยู่ หรือฉบับที่เผยแพร่ต้องมีผู้เผยแพร่ที่ไม่ใช่ผู้แก้ล่าสุด
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_publisher_check"
  CHECK ("draft" IS NOT NULL OR ("published_by" IS NOT NULL AND "published_by" <> "author_id"));

ALTER TABLE "site_media" ADD CONSTRAINT "site_media_mime_check"
  CHECK ("mime" IN ('image/jpeg', 'image/png', 'image/webp'));
ALTER TABLE "site_media" ADD CONSTRAINT "site_media_size_check" CHECK ("size" > 0);

-- บทบาทใหม่สำหรับเนื้อหาเว็บ
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_role_check";
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_check"
  CHECK ("role" IN ('maker', 'checker', 'approver', 'finance_admin', 'board', 'system_admin', 'content_editor', 'content_publisher'));