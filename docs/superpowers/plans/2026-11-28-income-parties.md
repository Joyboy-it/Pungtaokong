---
name: Income party registry
overview: รวมผู้ประมูลและผู้บริจาคเป็นทะเบียนบุคคลภายนอกจุดเดียวสำหรับรายรับ โดยไม่จับคู่ชื่อซ้ำอัตโนมัติ และไม่รวมผู้ใช้ระบบหรือผู้รับเงินของรายจ่าย
todos:
  - id: schema
    content: Migration parties คัดลอกแถวเดิมโดยคง UUID และรหัส BID เดิม
    status: in_progress
  - id: module
    content: "โมดูล parties: สร้าง แก้ ค้น ลบเฉพาะที่ไม่ถูกใช้ ล้างข้อมูลส่วนตัว"
    status: pending
  - id: rewire
    content: ยอดขายและบริจาคชี้ party และคัดลอกชื่อตอน Post
    status: pending
  - id: ui
    content: หน้าทะเบียนเดียว การ์ดรายรับ คำศัพท์ และ ADR
    status: pending
isProject: false
---

# ทะเบียนบุคคลภายนอกรายรับ

> สำหรับผู้ลงมือ: ใช้ `/implement` ทีละ task และ `tdd` ทุก task ใช้ `code-review` ชุดเดียวตอนจบทั้งแผน เมื่ออนุมัติแผนนี้ ให้บันทึกฉบับเดียวกันที่ `docs/superpowers/plans/2026-11-28-income-parties.md` ก่อนลงมือ

**Goal:** คนนอกมูลนิธิหนึ่งคนอยู่แถวเดียว แล้วเป็นผู้ประมูลได้เมื่อมียอดขาย และเป็นผู้บริจาคได้เมื่อมีรายการบริจาค

**Architecture:** โมดูลกลางใหม่ `src/modules/parties` ตาราง `parties` ประมูลและบริจาคชี้มาที่นี่ บทบาทไม่เก็บเป็นช่องติ๊ก แต่ดูจากรายการที่อ้างถึง ตอน Post คัดลอกชื่อลงรายการ เพื่อให้การล้างข้อมูลส่วนตัวไม่แก้ใบที่ลงบัญชีแล้ว

**Tech Stack:** Next.js 16, Prisma 7 / PostgreSQL, Zod, Vitest

**Spec:** ข้อตกลงในแชท 2026-11-28, [GLOSSARY.md](GLOSSARY.md), [docs/adr/0002-financial-invariants-enforced-in-database.md](docs/adr/0002-financial-invariants-enforced-in-database.md)

**ไม่อยู่ในแผนนี้:** จับคู่ชื่อซ้ำของข้อมูลเก่า, ผู้รับเงินของรายจ่าย, จอดรถ, ห้องเช่า, หน้าทำบุญสาธารณะ

```mermaid
flowchart LR
  party[บุคคลภายนอก]
  sale[ยอดขายประมูล]
  gift[รายการบริจาค]
  party --> sale
  party --> gift
  sale -->|"ตอน Post"| saleName[ชื่อบนยอดขาย]
  gift -->|"ตอน Post"| giftName[ชื่อบนบริจาค]
```

## Global Constraints

- migration ใหม่เท่านั้น เลขถัดไป `prisma/migrations/20261128100000_parties/` ห้ามแก้ migration เดิม และห้ามรันกับฐานแอปจนกว่าผู้ใช้สั่ง เทสที่แตะฐานใช้ฐานเทสเท่านั้น และต้องหยุดถามก่อนรันครั้งแรก
- เงินยังเป็น `numeric(18,2)` / Decimal, PK เป็น UUID, วันที่ธุรกิจเป็น `date` ตามเวลาไทย
- ไม่เพิ่มสิทธิ์ใหม่ ผู้ทำรายการ (`record.create`) เพิ่ม แก้ และลบคนที่ยังไม่ถูกใช้ ผู้ดูแลการเงิน (`treasury.manage`) ล้างข้อมูลส่วนตัว ผู้ดูแลระบบไม่มีสิทธิ์ทำรายการการเงิน
- บริจาคที่ไม่ระบุชื่อยังเป็น `party_id` ว่าง ไม่สร้างแถวคนปลอม
- audit ของบุคคลภายนอกเก็บเฉพาะชื่อฟิลด์ที่เปลี่ยน ไม่เก็บชื่อ โทรศัพท์ ที่อยู่ หรือหมายเหตุ ตามแบบผู้ประมูลปัจจุบัน เพื่อให้การล้างข้อมูลได้ผล

## Review Focus

- คนเก่าสองแถวที่ชื่อเหมือนกันต้องยังเป็นสองคน ไม่ถูกรวมเอง
- รายการที่ Post แล้วต้องโชว์ชื่อตอนบันทึก แม้ภายหลังล้างชื่อในทะเบียน
- ลบคนที่มียอดขายหรือบริจาคแล้วต้องไม่ผ่าน ทั้งในแอปและที่ foreign key
- คนที่ล้างข้อมูลแล้วห้ามถูกเลือกในร่างใหม่ และห้ามแก้ต่อ
- รหัส `BID-...` ของผู้ประมูลเดิมต้องไม่เปลี่ยน

## Task 1: ตารางและการย้ายแถวเดิม

**Files:**
- Create: `prisma/migrations/20261128100000_parties/migration.sql`
- Modify: [prisma/schema.prisma](prisma/schema.prisma), [src/modules/numbering/internal/issue.ts](src/modules/numbering/internal/issue.ts)
- Test: `tests/parties/schema.test.ts`

**Interfaces:**
- Produces: ตาราง `parties` (`id`, `code` unique, `kind` เป็น `person` หรือ `company`, `name`, `phone`, `address`, `note`, `anonymized_at`, `created_by`, `created_at`) และคอลัมน์ `party_id`, `party_name` บน `auction_sales` กับ `donations`

- [ ] เขียนเทสว่าหลัง migration แถวผู้ประมูลเดิมยังหาเจอใน `parties` ด้วย id เดิมและรหัส `BID` เดิม, แถวยอดขายชี้ `party_id` นั้น, ผู้บริจาคเดิมได้รหัส `PTY-ปี-ลำดับ` และ id เดิม, ถ้า id ของสองตารางชนกัน migration ต้องล้ม
- [ ] เขียน SQL มือ: คัดลอก `bidders` และ `donors` เข้า `parties` โดยคง UUID ไม่จับคู่ด้วยชื่อ ผู้บริจาคเดิม `kind = person` และออกเลข `PTY` ผ่าน `doc_counters` ให้ลำดับถัดไปไม่ชน ย้าย foreign key จาก `bidder_id` / `donor_id` ไป `party_id` แล้วค่อย drop ตารางเก่า `party_name` ว่างจนกว่าจะ Post ใหม่
- [ ] trigger: ลบแถวที่ถูกอ้างอิงไม่ได้เพราะ foreign key `RESTRICT` แถวที่ Post แล้วยังแก้ไม่ได้ด้วย trigger เดิม การเขียน `party_name` ต้องอยู่ในคำสั่งเดียวกับที่ตั้ง `posted_at`
- [ ] เพิ่ม `PTY` ใน `DOC_TYPES`
- [ ] หยุดถามผู้ใช้ก่อนรันเทสนี้ครั้งแรก คาดว่าผ่านบนฐานเทส

## Task 2: โมดูลบุคคลภายนอก

**Files:**
- Create: `src/modules/parties/index.ts`, `src/modules/parties/internal/{errors,types,access,parties}.ts`
- Test: `tests/parties/parties.test.ts`

**Interfaces:**
- Consumes: `numbering.next(tx, "PTY", at)`, `audit.record`, `can`
- Produces: `parties.create(tx, by, { kind: "person" | "company"; name: string; phone?: string; address?: string; note?: string }) -> { id, code }`, `update`, `get`, `list(tx, actor, { q?, page? })`, `remove` เมื่อไม่มีทั้งยอดขายและบริจาค, `anonymize(tx, by, id, reason)` เฉพาะ `treasury.manage`

- [ ] เทสแดงแล้วเขียว: ผู้ทำรายการสร้างได้และได้รหัส `PTY-ปี-ลำดับ` ผู้ไม่มีสิทธิ์สร้างไม่ได้ ชื่อว่างไม่ผ่าน คนที่ล้างข้อมูลแล้วแก้หรือเลือกในรายการใหม่ไม่ได้ `anonymize` ล้างชื่อเป็นข้อความคงที่ ล้างโทรศัพท์ ที่อยู่ หมายเหตุ และต้องมีเหตุผล `remove` ของคนที่ถูกใช้แล้วได้รหัส `PARTY_IN_USE`
- [ ] audit ไม่ใส่ค่าชื่อหรือเบอร์

## Task 3: ให้ประมูลและบริจาคใช้ทะเบียนนี้

**Files:**
- Modify: [src/modules/auction/internal/sales.ts](src/modules/auction/internal/sales.ts), [src/modules/auction/internal/bidders.ts](src/modules/auction/internal/bidders.ts) และจุดที่อ่าน `bidder.name` ใน payments, receivables, clearings, write-offs, reports
- Modify: [src/modules/donations/internal/donations.ts](src/modules/donations/internal/donations.ts), [src/modules/donations/internal/donors.ts](src/modules/donations/internal/donors.ts)
- Modify: [src/modules/auction/index.ts](src/modules/auction/index.ts), [src/modules/donations/index.ts](src/modules/donations/index.ts) ให้ `bidders` และ `donors` เรียก `parties` ต่อ เพื่อไม่พังผู้เรียกเก่าระหว่างย้ายหน้า
- Test: [tests/donations/donations.test.ts](tests/donations/donations.test.ts) และเทสประมูลที่สร้างผู้ประมูล

- [ ] ร่างเก็บ `partyId` หน้าจอและรายงานที่ยังไม่ Post แสดงชื่อปัจจุบัน
- [ ] ตอน Post เขียน `party_name` จากชื่อขณะนั้น และใช้ชื่อนั้นใน memo ของสมุดรายวัน หลัง Post หน้าใบรับเงินและหน้ารายละเอียดใช้ `party_name`
- [ ] เทส: สร้างคนเดียว แล้วทั้งยอดขายและบริจาคชี้คนนั้นได้ หลัง Post แล้ว `anonymize` ใบที่ลงบัญชีแล้วยังเป็นชื่อเดิม ร่างใหม่เลือกคนนี้ไม่ได้

## Task 4: หน้าทะเบียนเดียว

**Files:**
- Create: `src/app/(app)/app/(guarded)/parties/page.tsx`, `new/page.tsx`, `[id]/page.tsx`, `[id]/edit/page.tsx`, `PartyForm.tsx`, `actions.ts`
- Modify: ฟอร์มบริจาคและตัวเลือกผู้ประมูลให้ค้นจาก `parties.list` ทางลัดใน [src/app/(app)/app/(guarded)/auction/page.tsx](src/app/(app)/app/(guarded)/auction/page.tsx) และหน้ารายการบริจาค หน้าแรกใน [src/app/(app)/app/(guarded)/page.tsx](src/app/(app)/app/(guarded)/page.tsx) เพิ่มการ์ดใต้หัวข้อรายรับ
- Modify: [src/i18n/messages.ts](src/i18n/messages.ts), [GLOSSARY.md](GLOSSARY.md), `docs/adr/0003-one-income-party-registry.md`, [design-system/pungtaokong/pages/auction.md](design-system/pungtaokong/pages/auction.md)
- Test: `tests/ui/parties.test.tsx` และเทสหน้าแรกที่มีอยู่

- [ ] หน้ารายชื่อค้นจากชื่อ รหัส หรือโทรศัพท์ แสดงป้ายผู้ประมูลหรือผู้บริจาคเมื่อมีรายการนั้นจริง ฟอร์มเลือกชนิดบุคคลหรือนิติบุคคล
- [ ] การ์ดหน้าแรกชื่อ “บุคคลภายนอก” เห็นได้เมื่อเห็นรายรับ ลิงก์เก่า `/app/auction/bidders` และ `/app/auction/donors` เปิดหน้าใหม่ของคนคนนั้น
- [ ] คำศัพท์: **บุคคลภายนอก** คือคนหรือหน่วยงานนอกมูลนิธิที่ให้เงินหรือเป็นหนี้จากรายรับ **ผู้ประมูล** และผู้บริจาคยังเป็นบทบาท ไม่ใช่ทะเบียนคนละเล่ม ห้ามใช้คำว่าลูกค้า ADR บันทึกว่าไม่รวมชื่อซ้ำอัตโนมัติ และไม่รวมผู้รับเงินของรายจ่าย
- [ ] หน้าตาตาม [design-system/pungtaokong/MASTER.md](design-system/pungtaokong/MASTER.md) ปุ่มมีไอคอนและข้อความ ภาษาไทย
- [ ] ลบโมดูล `donors.ts` และ `bidders.ts` เมื่อไม่มีผู้เรียกเหลือ แล้วรัน `npm run lint` เทสฐานข้อมูลรันเมื่อผู้ใช้สั่งเท่านั้น
