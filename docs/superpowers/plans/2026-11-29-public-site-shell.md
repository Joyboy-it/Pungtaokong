# โครงเว็บไซต์มูลนิธิ (เฟส 1: โครงหน้า + Layout) Implementation Plan

> **For agentic workers:** ใช้ `/implement` ทำตามแผนทีละงาน ขั้นตอนใช้ checkbox (`- [ ]`) ตามกฎ `.cursor/rules/ai-workflow.mdc`

**Goal:** เพิ่มเว็บไซต์สาธารณะของมูลนิธิในแอปเดียวกับระบบการเงิน วางเส้นทาง Header/Footer และ Layout หน้าแรกครบทุกส่วนด้วยเนื้อหาตัวอย่างคงที่

**Architecture:** route group `src/app/(public)/(site)/` มี `layout.tsx` ของเว็บ (Header, Footer, ปุ่มบริจาคติดล่างบนมือถือ) หน้า `/login` อยู่นอกกลุ่มจึงไม่ได้ chrome เว็บ เมนูอ่านจาก `site-nav.ts` ที่ระบุหน้าที่สร้างแล้ว ข้อมูลตัวอย่างอยู่ใน `content.ts` ไม่มีฐานข้อมูล

**Tech Stack:** Next.js 16 (App Router, CSS Modules), React 19, Vitest + jsdom

**Spec:** แผนที่ผู้ใช้อนุมัติในแชทวันที่ 2026-11-29 (อยู่ในแอปเดียวกัน, ระดับโครงเว็บ) และ `design-system/pungtaokong/pages/public-site.md`, `docs/adr/0008-public-site-in-same-app.md`

**โมดูลกลางที่แตะ:** ไม่มี (ไม่แตะ db, auth, permissions, audit, approval, ledger) ไม่มี migration

## Global Constraints

- เฟส 1 ไม่แสดงข้อมูลการเงินจริง ไม่รับเงินออนไลน์ ไม่มี carousel/slider/pop-up/animation
- URL ภาษาอังกฤษ เมนูภาษาไทย ไทยภาษาเดียว ไม่มีช่องค้นหา
- เมนูแสดงเฉพาะหน้าที่สร้างแล้ว ไม่มีลิงก์ตาย
- ธีมแดงมงคล: สีทองใช้เฉพาะปุ่มบริจาค (`--site-donate`, ตัวอักษร `--site-on-donate` 10.54:1) เปลี่ยนจากน้ำเงิน/ส้มตามที่ผู้ใช้ขอหลังทำเสร็จ
- ห้าม commit จนกว่าผู้ใช้สั่ง ห้ามอ่านค่าใน `.env*`

## Tasks

- [ ] **T1 เอกสารออกแบบ:** แก้ `MASTER.md` (Front Page) และสร้าง `pages/public-site.md` พร้อมค่าคอนทราสต์ที่คำนวณแล้ว
- [ ] **T2 ADR และคำศัพท์:** `docs/adr/0008-public-site-in-same-app.md` และหัวข้อ "เว็บไซต์สาธารณะ" ใน `GLOSSARY.md`
- [ ] **T3 โครงเว็บ:** `src/ui/tokens.css` (โทเคน `--site-*`), `(site)/layout.tsx`, `SiteHeader`, `SiteFooter`, `site-nav.ts`, ย้าย `page.tsx` เข้า `(site)`
  - ตรวจ: เทสต์ `tests/ui/site-nav.test.ts`, `tests/ui/site-shell.test.tsx`
- [ ] **T4 ส่วนหน้าแรก 9 ส่วน:** ใน `(site)/_components/` ใช้ `content.ts`
  - ตรวจ: `tests/ui/site-home.test.tsx`
- [ ] **T5 หน้าเฟส 1:** `/about`, `/projects`, `/projects/[slug]`, `/news`, `/news/[slug]`, `/donate`, `/contact`, `/privacy`, `not-found`
  - ตรวจ: เทสต์เนื้อหาหน้ารายละเอียดและ slug ที่ไม่มี
- [ ] **T6 SEO:** `src/app/sitemap.ts`, `src/app/robots.ts`, metadata + Open Graph (อ่าน `node_modules/next/dist/docs/` ก่อน)
  - ตรวจ: `tests/ui/site-seo.test.ts` (sitemap ไม่รวม `/login` และ `/app`)
- [ ] **T7 ตรวจรวม:** `npm run lint`, `npm run build`, `npm test` (ไม่รันเทสที่ใช้ฐานข้อมูล), เปิดดู 375/768/1024/1440 และซูม 200%
- [ ] **T8 ปิดงาน:** `verification-before-completion` แล้ว `finishing-a-development-branch` หยุดรออนุมัติก่อน merge

## นอกขอบเขต

บอร์ดประกาศ + แอดมินอนุมัติ (เฟส 2), ระบบสปอนเซอร์/แบนเนอร์/สถิติ (เฟส 3), CMS, สมัครอาสา, ปฏิทินกิจกรรม, ช่องค้นหา, สลับ TH/EN, บริจาคออนไลน์, สคีมาฐานข้อมูล
