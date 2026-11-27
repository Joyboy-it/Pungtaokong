-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'th';

-- Check
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_language_check" CHECK ("language" IN ('th', 'en', 'zh-Hant'));
