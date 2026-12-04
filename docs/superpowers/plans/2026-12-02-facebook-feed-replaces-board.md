# แผน: ฟีด Facebook แทนบอร์ดประกาศ

ออกแบบที่ `docs/design/facebook-feed-replaces-board.md` ผู้ใช้สั่งให้ลงมือแล้ว ("ทำการแก้ไขให้เรียบร้อย")

โมดูลกลางที่แตะ: db (migration DROP ใหม่, ไม่รัน), approval flow ของ `site-content` (ถอดกิ่งประกาศ), ไม่แก้ audit log ไม่เพิ่ม permission

## ขั้นตอนและวิธีตรวจ

1. **โมดูล `site-content`**
   - `kinds.ts`: ถอด `announcements` ออกจาก `CONTENT_KINDS`/`KIND_SPECS`/ป้ายสถานะ เพิ่มคีย์ `facebook` ใน `SETTING_KEYS`/`SETTING_SPECS` และค่าเริ่มต้น `FACEBOOK_DEFAULTS`
   - `parse.ts`: ถอดกิ่งประกาศ เพิ่ม schema `facebook` (allowlist โฮสต์ Facebook) `FacebookSetting` `settingToForm` และฟังก์ชัน `facebookPluginSrc`
   - `content.ts`, `index.ts`, `public.ts`, `media.ts`: ถอด `rejectAnnouncement` `listAnnouncements` `PublicAnnouncement` และการอ้างภาพ
   - ตรวจ: `tests/site-content/parse.unit.test.ts` (เพิ่มเทสต์ facebook), `tsc`
2. **สาธารณะ**
   - `FacebookFeed` (client, กดปุ่มก่อนโหลด) แทน aside ของบอร์ดใน `NewsAndBoard` → เปลี่ยนชื่อเป็น `NewsAndFacebook`
   - `config.ts` เพิ่ม `facebook` ใน `SiteConfig`, `site-data.ts` ถอดประกาศ และเปลี่ยนรหัสแคชเป็น `config-v3`
   - ลบ `/board`, `AnnouncementCard`, รายการใน `sitemap.ts` และ `site-nav.ts`
   - ตรวจ: `tests/ui/site-home.test.tsx`, `site-pages`, `site-nav`, `site-seo`, เทสต์ใหม่ `site-facebook.test.tsx`
3. **หลังบ้าน**: ถอด `rejectAnnouncementAction` ปุ่มไม่อนุมัติ ไอคอน/การ์ดประกาศในหน้ารวม และข้อความที่อ้างประกาศ ตรวจ: `tests/ui/site-admin.test.tsx`
4. **db**: ลบ model `SiteAnnouncement` ใน `schema.prisma` เพิ่ม `prisma/migrations/20261202110000_drop_site_announcements/migration.sql` (DROP TABLE) เขียนมือ ไม่รัน ไม่แก้ migration เดิม ตรวจ: `prisma validate/generate`
5. **ข้อมูลตัวอย่าง เทสต์ เอกสาร**: `scripts/seed-site-sample`, `tests/helpers/site-fixtures.ts`, `lifecycle.test.ts`, `sample-data.unit.test.ts`, GLOSSARY, ADR 0013, `public-site.md`
6. **ตรวจรวม**: `npx tsc --noEmit`, `npm run lint`, `npm run build`, เทสต์ที่ไม่ใช้ฐานข้อมูลผ่าน config ชั่วคราวที่ไม่มี `globalSetup` จากนั้น code-review เทสต์ฐานข้อมูลและการรัน migration รอผู้ใช้สั่ง (และถามเรื่องสำรองข้อมูลก่อน)
