# ปรับปรุงหลังบ้านเว็บไซต์ (/app/site)

อ้างอิง: `docs/adr/0012-site-content-draft-over-live.md`, `docs/design/site-admin-improvements.md`

## ขั้นตอนและวิธีตรวจ

1. เทสต์ก่อน (`tdd`): `tests/site-content/parse.unit.test.ts`, `tests/site-content/window.unit.test.ts` (ใหม่), `tests/ui/site-config.test.ts`, `tests/ui/site-home.test.tsx`, `tests/ui/site-admin.test.tsx`, `tests/site-content/lifecycle.test.ts` (ใช้ฐานข้อมูล เขียนไว้ รันเมื่อผู้ใช้สั่ง) ตรวจ: เทสต์ใหม่ล้มก่อนแก้โค้ด
2. migration ใหม่ `prisma/migrations/20261202100000_site_content_draft_over_live/migration.sql` (เขียน SQL มือ ห้ามแก้ migration เดิม ห้ามรันกับฐานข้อมูล) และ `prisma/schema.prisma` ตรวจ: `npx prisma generate`
3. `src/modules/site-content/kinds.ts`: `LINK_DESTINATIONS`, ช่องใหม่ของ `notice`/`hero`, `windowState`, `itemStateLabel`, hint ลำดับแสดงตามประเภท
4. `src/modules/site-content/internal/parse.ts`: ชนิดและ schema ของ `notice`/`hero` (ค่าว่างใช้ค่าเริ่มต้น), `settingToForm`, `normalizeContentValues`
5. `src/modules/site-content/internal/settings.ts`, `index.ts`: `getDraftSettings`
6. `src/modules/site-content/internal/content.ts`: ฉบับแก้ไขซ้อนฉบับที่แสดงอยู่ใน `updateItem`, `publishItem`, `archiveItem`, `rejectAnnouncement`, `listItems`, `getItem`; ฟังก์ชันใหม่ `discardItemDraft`, `contentCounts` (แทน `pendingCounts`)
7. หน้าเว็บสาธารณะ: `config.ts`, `content.ts`, `_components/HomeSections.tsx`
8. หลังบ้าน: `site/page.tsx`, `site/[kind]/page.tsx`, `site/[kind]/[id]/page.tsx`, `site/settings/page.tsx`, `site/preview/page.tsx` (ใหม่), `_components/ItemEditor.tsx`, `ReviewPanel.tsx`, `FieldsForm.tsx`, `actions.ts`, `messages.ts`
9. `scripts/seed-site-sample/data.ts`, `design-system/pungtaokong/pages/public-site.md`, คอมเมนต์ใน `prisma/schema.prisma`, `GLOSSARY.md`, หมายเหตุใน ADR 0009
10. ตรวจรวม: `npx prisma generate`, `npm run lint`, `npm run build`, เทสต์ที่ไม่ใช้ฐานข้อมูล (คอนฟิก vitest ชั่วคราวไม่มี `globalSetup`) แล้ว `verification-before-completion` และ `code-review` หยุดรออนุมัติก่อน merge

## โมดูลกลางที่แตะ

ฐานข้อมูล (migration ใหม่), approval flow และ audit log ของ `site-content` ไม่เพิ่มสิทธิ์ใหม่ ไม่แตะ auth, accounting หรือการเงิน
