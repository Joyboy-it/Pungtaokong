---
name: ลบรอบประมูลทั้งหมด
overview: เลิกใช้ตาราง auction_events ทั้งหมด ย้ายวันที่ประมูลไปเก็บบนยอดขาย (auction_sales.held_on) ด้วย migration ใหม่ที่ย้ายข้อมูลเดิมโดยไม่ทำให้รายการที่ Post แล้วเปลี่ยนค่า แล้วลบโค้ดและหน้ารอบประมูลทั้งหมด
todos:
  - id: tests-first
    content: เขียนและแก้เทสตามข้อ 4 (helper, schema, sales, ลบเทสรอบ, เทสใหม่ของ heldOn)
    status: completed
  - id: migration
    content: แก้ schema.prisma และเขียน migration SQL มือ (ย้าย held_on, constraint ใหม่, drop event) ยังไม่รัน
    status: completed
  - id: module
    content: "แก้โมดูล auction: ลบ events, sales/receivables/reports ใช้ heldOn, types, errors, numbering AUC"
    status: completed
  - id: ui
    content: ลบหน้าและ action ของรอบ ปรับหน้าแรกเป็นยอดขายล่าสุด ปรับ SaleCounter, หน้ารายละเอียดยอดขาย, receivables, domain-messages
    status: completed
  - id: docs
    content: แก้ DOC.MD, GLOSSARY.md, เพิ่ม ADR, design-system auction.md, คัดลอกแผนไป docs/superpowers/plans
    status: completed
  - id: verify
    content: รัน lint, build, เทสที่ไม่ใช้ฐานข้อมูล แจ้งสิ่งที่ยังไม่ได้รัน หยุดรออนุมัติ
    status: in_progress
isProject: false
---

# ลบรอบประมูลทั้งหมด

## ข้อตกลง
- ผู้ใช้ยืนยัน: ลบทั้งหมด, มีข้อมูลจริงที่ Post แล้ว (ต้องย้ายข้อมูล), แก้ `DOC.MD` ให้ตรงระบบใหม่
- วันที่ประมูลเก็บที่ `auction_sales.held_on` (DATE) ใช้เฉพาะ `kind = 'sale'`; `kind = 'opening'` ใช้ `as_of` เหมือนเดิม
- ไม่มีการแก้วันที่หลังสร้างร่าง (UI ล็อกอยู่แล้ว และ service ไม่มีทางแก้) จึงเลิกใช้ error `EVENT_LOCKED`
- วันรับรู้ยอดขาย (`occurredOnOf`), วันรับเงินสด, วันครบกำหนด (`held_on + 14`), ฤดูกาล และรายงาน ใช้ `held_on` ของยอดขายแทน `event.heldOn` ค่าเท่าเดิม

## โมดูลกลางที่แตะ (ตามกฎโปรเจกต์ ต้องระบุก่อนลงมือ)
- **db / prisma**: migration ใหม่ 1 ไฟล์ ห้ามแก้ migration เดิม ห้ามรันกับฐานข้อมูลจนกว่าผู้ใช้สั่ง
- **numbering**: เอา `"AUC"` ออกจาก `DOC_TYPES` ใน `src/modules/numbering/internal/issue.ts` (ไม่มีใครออกเลขนี้แล้ว) แถว sequence เดิมในฐานข้อมูลปล่อยไว้ เทส `tests/numbering/numbering.test.ts` ที่ใช้ AUC เป็นตัวอย่างให้เปลี่ยนไปใช้ชนิดอื่น
- **accounting (journal)**: ไม่แก้โค้ด แต่วันที่ลงบัญชีมาจาก `occurredOnOf` ซึ่งเปลี่ยนแหล่งข้อมูล ต้องมีเทสยืนยันวันเดิม
- **audit**: ไม่แก้ audit log เดิม (`entity_type = 'auction_event'` คงอยู่เป็นประวัติ) รายการ audit ใหม่ของ createDraft เก็บ `heldOn` แทน `eventId`
- **approval**: ไม่แก้

## 1. Migration (SQL มือ ด้วย `prisma migrate dev --create-only`)
ไฟล์ใหม่ใน `prisma/migrations/` ตามลำดับถัดไป ทำตามลำดับนี้:
1. `ALTER TABLE auction_sales ADD COLUMN held_on DATE`
2. ย้ายข้อมูล: `ALTER TABLE auction_sales DISABLE TRIGGER auction_sales_protect;` แล้ว `UPDATE auction_sales s SET held_on = e.held_on FROM auction_events e WHERE e.id = s.event_id;` แล้ว `ENABLE TRIGGER` กลับ จำเป็นเพราะ trigger `protect_auction_record` ห้ามแก้แถวที่ Post แล้ว การแก้นี้เพิ่มเฉพาะค่าที่คัดลอกมา ไม่เปลี่ยนจำนวนเงิน เลขเอกสาร หรือสมุดรายวัน
3. ตรวจก่อนไปต่อด้วย `DO $$ ... RAISE EXCEPTION` ถ้ามีแถว `kind = 'sale'` ที่ `held_on` ยังว่าง
4. `DROP CONSTRAINT auction_sales_values_check` แล้วสร้างใหม่ จากฉบับล่าสุด (`20261127161000_auction_sale_settlement_required`) โดยเปลี่ยนเงื่อนไข `event_id IS NOT NULL` เป็น `held_on IS NOT NULL` (sale) และ `event_id IS NULL` เป็น `held_on IS NULL` (opening) เงื่อนไขอื่นคงเดิมทุกข้อ
5. `DROP INDEX auction_sales_event_id_idx`, ตัด FK `auction_sales_event_id_fkey`, `DROP COLUMN event_id`
6. `DROP TABLE auction_events` (trigger `auction_events_protect` และ `auction_events_no_truncate` ถูกลบพร้อมตาราง)
7. อัปเดต `prisma/schema.prisma`: ลบ model `AuctionEvent`, ลบ `eventId`/`event`/`@@index([eventId])` จาก `AuctionSale`, เพิ่ม `heldOn DateTime? @map("held_on") @db.Date` แล้ว `prisma generate`

ความเสี่ยงของ migration: ต้องให้ผู้ใช้สั่งรันเอง และควรสำรองฐานข้อมูลก่อน เพราะลบตารางแล้วย้อนกลับไม่ได้

## 2. โมดูล `src/modules/auction`
- ลบ `internal/events.ts` และ `events` ออกจาก `index.ts`
- `internal/types.ts`: ลบ `EventInput`, `EventRow`, `EventDetail`, `EventSummary`; ใน `SaleRow`/`SaleDetail` เอา `eventId`/`eventName` ออก เพิ่ม `heldOn: string | null`
- `internal/errors.ts`: ลบ `EVENT_LOCKED`
- `internal/sales.ts`:
  - `include` ตัด `event`; `occurredOnOf`, `syncCash`, `submit` ใช้ `row.heldOn`
  - `createDraft(tx, by, { heldOn, bidderId })` ตรวจวันด้วย `parsePastOrToday` (ผิดเป็น `DATE_FUTURE`/รูปแบบผิดเหมือนเดิม) แล้วเก็บ `heldOn`; audit `after: { kind, heldOn, bidderId, dueOn }`
  - `list` ตัดตัวกรอง `eventId`
- `internal/receivables.ts`: เปลี่ยน `eventName` เป็นวันประมูล (`heldOn`) และปรับ `receivables/page.tsx` บรรทัด 128 ให้แสดงวันที่แทนชื่อรอบ
- `internal/reports.ts`: `include` ตัด `event` ใช้ `sale.heldOn`

## 3. หน้าจอ `src/app/(app)/app/(guarded)/auction`
- ลบ `events/` ทั้งโฟลเดอร์ (`new`, `[id]`, `[id]/edit`) และ `EventForm.tsx`
- `actions.ts`: ลบ action สร้าง/แก้รอบ; `createSaleDraftAction({ bidderId, heldOn })` ตัด `eventId`
- `page.tsx` (หน้าแรกประมูล): หัวข้อ "รอบประมูล" เปลี่ยนเป็น "ยอดขายล่าสุด" ใช้ `auction.sales.list` แบ่งหน้าเหมือนเดิม แต่ละแถวแสดงผู้ประมูล วันที่ประมูล เลขเอกสาร สถานะ ลิงก์ไป `/app/auction/sales/[id]` ข้อความ `DESCRIPTION` ตัดคำว่า "รอบประมูล"
- `sales/new/page.tsx`, `sales/[id]/edit/page.tsx`, `SaleCounter.tsx`: ตัด `?event=`, `initialEvent`, `pickedEvent` ปุ่มย้อนกลับไป `/app/auction`
- `sales/[id]/page.tsx`: ตัดลิงก์รอบ แสดง "วันที่ประมูล" แทน; `BackLink` ไป `/app/parties/{bidderId}` หรือ `/app/auction`
- `domain-messages.ts`: ลบข้อความ `EVENT_LOCKED` (และรายการใน `tests/ui/domain-messages.test.ts`)
- ตรวจ `specs.ts`, `labels.ts`, `describe.ts` ว่ามีส่วนของรอบให้ลบ

## 4. เทส (เขียนก่อนแก้โค้ด ตาม `tdd`)
- `tests/helpers/auction.ts`: `AuctionWorld` ตัด `eventId` ใช้ `eventDate` เป็นวันประมูล; `draftSale` เรียก `createDraft({ heldOn: w.eventDate, bidderId })`
- ลบ `tests/ui/auction-events.test.tsx` และเทสรอบใน `tests/auction/events-bidders.test.ts` (คงเทสผู้ประมูล)
- แก้ `tests/auction/sales.test.ts` (ลบเทส `EVENT_LOCKED`, แก้การ UPDATE `auction_events` เป็น `auction_sales.held_on`), `tests/auction/schema.test.ts`, `tests/parties/schema.test.ts`, `tests/parties/parties.test.ts`, `receivables`, `payments`, `write-offs`, `reports`, `products`, `tests/ui/auction-payment-form.test.tsx`, `tests/ui/auction-sale-counter.test.tsx` (ลบเทส pinned event), `tests/numbering/numbering.test.ts`
- เพิ่มเทสใหม่: createDraft ปฏิเสธวันอนาคตและวันรูปแบบผิด; schema เช็ก constraint ใหม่ (sale ต้องมี `held_on`, opening ต้องไม่มี); วันที่ลงสมุดรายวันและฤดูกาลเท่าเดิมเมื่อใช้ `held_on`
- เทสที่ใช้ฐานข้อมูลเขียนไว้แต่ไม่รันจนกว่าผู้ใช้สั่งใช้ฐานข้อมูลเทส

## 5. เอกสาร
- `DOC.MD`: เอาหัวข้อ "ข้อมูลรอบประมูล" เลข AUC ตาราง `auction_events` และ "จัดการรอบประมูล" ออก ปรับ "รายรับประมูลแยกตามรอบ" เป็นแยกตามวันที่ประมูล
- `GLOSSARY.md`: ลบคำ "รอบประมูล (Auction Event)" ปรับนิยาม ผู้ประมูล, ยอดขายประมูล, รายได้ประมูล ให้ใช้ "วันที่ประมูล"
- ADR ใหม่ใน `docs/adr/` บันทึกการตัดสินใจเลิกรอบประมูลและย้าย `held_on` ไปยอดขาย พร้อมเหตุผล
- ปรับ `docs/adr/0001-double-entry-journal-from-phase-1.md` ตามต้องการเฉพาะถ้อยคำ "ณ วันรอบประมูล" (แจ้งผู้ใช้ก่อน)
- `design-system/pungtaokong/pages/auction.md` ลบส่วนรอบ/ปุ่ม/หน้ารายละเอียดรอบ และเพิ่มรายการยอดขายล่าสุดบนหน้าแรก
- คัดลอกแผนนี้ไป `docs/superpowers/plans/` ตาม workflow

## 6. ตรวจสอบก่อนบอกว่าเสร็จ
- `npm run lint`, `npm run build`, เทส UI/หน่วยที่ไม่ใช้ฐานข้อมูล
- ไม่รัน migration และเทสฐานข้อมูล จนกว่าผู้ใช้สั่ง และแจ้งชัดว่ายังไม่ได้รัน
- ใช้ `verification-before-completion` แล้วหยุดรออนุมัติก่อน merge (`finishing-a-development-branch`)
- ตรวจด้วยเบราว์เซอร์ต้องให้ผู้ใช้ login ให้