# แผน: ชื่อและโลโก้มูลนิธิ

ผู้ใช้สั่งให้ลงมือแล้ว ("navbar มูลนิธิ เป็น logo ดีกว่า และมีส่วนตั้งค่า ชื่อ มูลนิธิ และใส่ logo หลังบ้าน")

## ที่ตกลงกันแล้ว

- navbar แสดงโลโก้อย่างเดียว ถ้ายังไม่มีโลโก้แสดงไอคอนแทนก่อน (ชื่อมูลนิธิเป็น alt ของรูปและเป็นข้อความที่โปรแกรมอ่านหน้าจออ่านได้)
- ขอบเขต: เว็บสาธารณะ (navbar, footer, ชื่อแท็บ, SEO/แชร์ลิงก์, ไอคอนแท็บ) และใบรับเงิน/บิลที่พิมพ์ ไม่รวมแถบบนหลังบ้าน (`AppShell.tsx` คงของเดิม)
- รูปรับเฉพาะ JPEG/PNG/WebP ไม่เกิน 5 MB ตามกลไกอัปโหลดเดิม ไม่รับ SVG

## การ์ดใหม่ `identity` "ข้อมูลมูลนิธิ"

ค่าเก็บเป็น JSON ใน `site_settings` จึงไม่มี migration

- `name` ชื่อมูลนิธิ (บังคับ)
- `tagline` คำอธิบายสั้น ใช้เป็น description ของ SEO (ว่าง = ใช้ `TAGLINE` เดิม)
- `logoMediaId` โลโก้ (ช่องอัปโหลดภาพเดิม)
- ยังไม่เคยเผยแพร่: ชื่อ "มูลนิธิ" จาก `FOUNDATION_NAME` ไม่มีโลโก้
- ร่างก่อนเผยแพร่ ผู้เผยแพร่ต้องไม่ใช่ผู้แก้ล่าสุด ลง audit log ผ่านกลไกเดิม

## โมดูลกลางที่แตะ

- `site-content`: `kinds.ts`, `internal/parse.ts`, `internal/settings.ts` (ตรวจว่ารูปมีอยู่จริง), `internal/media.ts` (โลโก้ที่เผยแพร่แล้วเปิดผ่าน `/media/[id]` ได้), `index.ts` (เพิ่ม `getFoundationIdentity`)
- audit log, approval/publish flow, auth, db: ใช้ของเดิม ไม่แก้

## ขั้นตอนและวิธีตรวจ

1. **module** (เทสต์ก่อน): `tests/site-content/parse.unit.test.ts` แล้วจึงแก้ `kinds.ts`, `parse.ts`, `settings.ts`, `media.ts`, `index.ts` ตรวจด้วยเทสต์หน่วย
2. **config**: `(site)/config.ts` เพิ่ม `identity` ใน `SiteConfig`, `site-data.ts` ขึ้นแคช `config-v5` ตรวจด้วย `tests/ui/site-config.test.ts`
3. **public-ui**: `SiteHeader` (โลโก้หรือไอคอนสำรอง), `SiteFooter`, `(site)/layout.tsx` ใช้ `generateMetadata`, `site.module.css` ตรวจด้วย `tests/ui/site-shell.test.tsx` และดูในเบราว์เซอร์
4. **receipts**: ใบรับเงิน/บิล 3 หน้าอ่าน `getFoundationIdentity()` แสดงโลโก้และชื่อ ตรวจด้วยการเปิดหน้าและ build
5. **seed-docs**: seed ตัวอย่าง (ไม่มีโลโก้), `GLOSSARY.md`, `public-site.md`, หมายเหตุ ADR 0009/0012
6. **verify**: `npm run lint`, `npx tsc --noEmit`, `npm run build`, เทสต์ที่ไม่ใช้ฐานข้อมูล, code-review เทสต์ที่ใช้ฐานข้อมูลรอผู้ใช้สั่ง

## ข้อควรรู้

- ใบรับเงิน/บิลดึงชื่อตอนเปิดดู ไม่ได้เก็บสำเนาในเอกสาร หากเปลี่ยนชื่อ ใบเก่าที่พิมพ์ซ้ำจะขึ้นชื่อใหม่ ถ้าต้องล็อกชื่อตามวันออกเอกสารต้องแก้สคีมา แยกงานภายหลัง
- ต้องเผยแพร่การ์ด (โดยคนละคนกับผู้แก้) จึงเห็นโลโก้บนเว็บจริง
