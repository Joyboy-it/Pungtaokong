-- อัลบั้มภาพของโครงการและข่าว แยกจากภาพปกที่ใช้ในการ์ด
ALTER TABLE "site_projects" ADD COLUMN "gallery_media_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
ALTER TABLE "site_news" ADD COLUMN "gallery_media_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
