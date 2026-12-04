# แผน: หนังสือ/วารสาร Flipbook (SiteBook) revision 2

ผู้ใช้สั่งให้ลงมือตามแผนฉบับ "PDF Flipbook for books and journals (SiteBook), revision 2" แล้ว (ไฟล์แผนต้นทางอยู่ใน `.cursor/plans/` ของผู้ใช้ ไม่แก้)

## ที่ตกลงกันแล้ว

- เนื้อหาประเภทที่ห้าของเว็บสาธารณะ `books` ใช้กลไกเดิม: ร่าง เผยแพร่สองคน ฉบับแก้ไข (ADR 0012) เลิกแสดง audit log
- แอดมินเลือก PDF ในเบราว์เซอร์ เบราว์เซอร์แปลงทีละหน้าเป็น WebP (หน้าเต็ม 1600px และภาพย่อ 320px) แล้วอัปโหลดผ่าน **upload session** ที่ต่อได้และไม่ซ้ำ
- เก็บ PDF ต้นฉบับในที่เก็บส่วนตัว `SITE_BOOK_SOURCE_DIR` แยกจาก `SITE_MEDIA_DIR` ไม่มีเส้นทางสาธารณะ
- หน้าเว็บ `/books` และ `/books/[slug]` อ่านด้วย `page-flip` โหลดเฉพาะหน้าในหน้าต่างปัจจุบัน ±2
- ค่าที่ผู้ใช้ยังไม่ตอบ ใช้ค่าที่แนะนำในแผน: ไม่ให้สาธารณะโหลดต้นฉบับ, 1600px, เก็บ 7/30/90 วัน, เพดานต้นฉบับ 1 GB (ปรับเป็นค่าคงที่ในโค้ดได้)

## โมดูลกลางที่แตะ

- `site-content`: `kinds.ts`, `internal/parse.ts`, `internal/content.ts`, `internal/media.ts`, `internal/public.ts`, `internal/sniff.ts`, `index.ts` และไฟล์ใหม่ `internal/book-uploads.ts`, `internal/book-cleanup.ts`
- `prisma/schema.prisma` และ migration ใหม่ `20261203100000_site_books` (เขียนมือ ไม่รันกับฐานข้อมูล)
- audit log, identity (permissions), db, approval/publish flow: ใช้ของเดิม ไม่แก้

## ขั้นตอนและวิธีตรวจ

1. **plan-doc**: เอกสารนี้ ADR 0015 และคำศัพท์ใน `GLOSSARY.md`
2. **schema**: ตาราง `site_books`, `site_book_uploads`, `site_book_upload_pages` และ CHECK ในไฟล์ migration ใหม่ สร้าง DDL ด้วย `prisma migrate diff` (ไม่ต่อฐานข้อมูล) แล้วเติม SQL มือ ตรวจด้วย `npx prisma validate` และ `npx prisma generate`
3. **upload-session**: บริการ session (สร้าง/ต่อ, อัปโหลดหน้าแบบ idempotent, ชิ้นไฟล์ต้นฉบับตาม offset, finish, cancel) และ route handler ตรวจด้วยเทสต์หน่วย
4. **pdf-validation**: `sniffPdf`, จำนวนหน้า 1–1000, ขนาดตามพื้นที่ว่าง (`statfs`), ตั้งค่า PDF.js แบบปลอดภัย ตรวจด้วยเทสต์หน่วยและเทสต์ UI
5. **module**: เพิ่ม `books` ใน kinds/parse/content/media/public โดย `uploadId` ถูกแปลงเป็นอาร์เรย์หน้าตอนบันทึกและตอนเผยแพร่ ตรวจด้วยเทสต์หน่วย
6. **admin-pdf**: `PdfPagesField` และ worker แปลง PDF ทีละหน้า ตรวจด้วยเทสต์ UI (mock worker/fetch)
7. **flipbook**: `FlipBook` ตรวจด้วยเทสต์ UI (mock `page-flip`)
8. **public-pages**: `/books`, `/books/[slug]`, `BookCard`, ส่วนหน้าแรก, เมนู, sitemap
9. **cleanup**: ล้าง session ที่ค้าง/ยกเลิก ตรวจเงื่อนไขการเลือกด้วยเทสต์หน่วย
10. **verify**: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` (เฉพาะที่ไม่ใช้ฐานข้อมูล) เทสต์ที่ใช้ฐานข้อมูลเขียนไว้แต่รันเมื่อผู้ใช้สั่ง

## ข้อควรรู้

- ไม่รัน migration และไม่ต่อฐานข้อมูลจนกว่าผู้ใช้สั่ง ดังนั้นเส้นทางที่ใช้ตารางใหม่ยังไม่ผ่านการทดสอบกับฐานข้อมูลจริง
- การแปลง PDF จริง (เล่มเล็ก 20 MB เล่มใหญ่ 660 MB) ต้องลองในเบราว์เซอร์หลังรัน migration และตั้ง `SITE_BOOK_SOURCE_DIR` ตัวเลขความจำและเวลายังไม่ได้วัด
