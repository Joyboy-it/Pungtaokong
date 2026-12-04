# ลบเช็คทั้งระบบ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

ในรีโปนี้ใช้ `/implement` แทน `superpowers:subagent-driven-development` และ `superpowers:executing-plans` ไม่ commit จนกว่าผู้ใช้สั่ง

**Goal:** ลบเช็คที่รับเข้าและเช็คที่จ่ายออก ทั้งหน้าจอ วิธีรับเงิน วิธีจ่าย และตารางเช็ค

**Architecture:** ลบพฤติกรรมเช็คออกจากโมดูลประมูล บริจาค และรายจ่าย ไม่สร้างตัวหุ้มแทน ชนิดวิธีรับและวิธีจ่ายเหลือ `"cash" | "transfer"` migration ใหม่ถอดตารางและคอลัมน์เมื่อยังไม่มีแถวเช็ค แล้วหยุดถ้าพบแถว

**Tech Stack:** Next.js 16, React 19, Prisma 7, PostgreSQL, zod, Vitest

**Spec:** `docs/design/no-cheques.md` และ `docs/adr/0011-no-cheques.md`

## Global Constraints

- เงินเป็น `numeric` / Decimal สกุลเงิน THB เท่านั้น ห้ามใช้ float
- ห้ามแก้ไฟล์ migration ที่มีอยู่ ไฟล์ใหม่คือ `prisma/migrations/20261201110000_drop_cheques/migration.sql`
- ห้ามรัน migration และห้ามรันเทสที่ต้องใช้ฐานข้อมูลจนกว่าผู้ใช้สั่ง `vitest` ปกติมี `globalSetup` ที่รัน `prisma migrate deploy`
- ห้ามอ่านค่าใน `.env*` ไปแสดง และห้าม commit
- โมดูลที่แตะ: Prisma schema และ migration, ผังบัญชี (`prisma/seed-chart.ts` และบัญชี 1030), คิวอนุมัติ (`describe.ts`), audit ของการเรียกเก็บถูกลบไปพร้อมโมดูล
- แถวที่ Post แล้วไม่ถูกลบ การตรวจก่อนเขียนแผนพบ 0 แถวเช็คในฐานข้อมูล `pungtaokong`
- ข้อความบนจอเป็นภาษาไทยตามสเปก
- แผนเก่าและ `docs/design/phase-1-design.md` ที่พูดถึงเช็คคงไว้เป็นประวัติ ไม่แก้

## Review Focus

- การโอนที่ไม่มีหลักฐานต้องถูกปฏิเสธเหมือนเดิม ทั้งรับชำระและรายจ่าย เทสอยู่ใน Task 2 และ Task 3
- รับชำระเงินสดยังต้องมีบัญชีเงิน บริจาคเงินสดยังบันทึกได้โดยไม่ผูกบัญชี เทสอยู่ใน Task 2
- ร่างหรือคำสั่งที่ส่ง `method: "cheque"` ต้องไม่ถูกบันทึก เทสอยู่ใน Task 2 และ Task 3
- หน้าแรกประมูลและหน้ารายรับไม่มีลิงก์ไป `/app/auction/cheques` เทสอยู่ใน Task 4
- migration ต้องหยุดถ้ามีแถวเช็คหรือมียอดบัญชี 1030 ไม่ลบเงียบ ๆ เทสอยู่ใน Task 1 และรันเมื่อผู้ใช้สั่งฐานข้อมูลเทส

---

### Task 1: ถอดเช็คออกจากฐานข้อมูล

**Files:**
- Create: `prisma/migrations/20261201110000_drop_cheques/migration.sql`
- Modify: `prisma/schema.prisma`
- Modify: `prisma/seed-chart.ts`
- Modify: `tests/helpers/chart.ts`
- Test: `tests/auction/schema.test.ts`
- Test: `tests/seed/seed.test.ts`

**Interfaces:**
- Consumes: ไม่มี
- Produces: `AuctionPayment`, `Donation` และ `Expense` ไม่มีฟิลด์เช็ค ไม่มีโมเดล `Cheque` และ `ChequeClearing` ไม่มีบัญชี `CHEQUE_PENDING`

- [x] **Step 1: เขียนเทสที่ยังล้ม**

ใน `tests/auction/schema.test.ts` ตรวจว่าไม่มีตาราง `cheques` และ `cheque_clearings` ไม่มีคอลัมน์ `cheque_no` บน `auction_payments`, `donations` และ `expenses` และข้อจำกัดปฏิเสธ `method = 'cheque'`

ใน `tests/seed/seed.test.ts` เอา `CHEQUE_PENDING` ออกจากรายการบัญชีที่ต้องมี

- [x] **Step 2: เขียน migration ตามลำดับในสเปก**

ชื่อข้อจำกัดที่ต้องถอดแล้วใส่ใหม่: `auction_payments_values_check`, `donations_values_check`, `expenses_values_check` กติกาตอน Post ตามสเปกหัวข้อ "ข้อมูล" บล็อก `DO $$` ต้อง `RAISE EXCEPTION` เมื่อพบแถวเช็ค บรรทัดของบัญชี 1030 หรือคดี `cheque_clearing`

- [x] **Step 3: ปรับ Prisma schema และผังบัญชี**

ลบโมเดลเช็ค ความสัมพันธ์ และคอลัมน์เช็ค เอาแถว `CHEQUE_PENDING` ออกจาก `prisma/seed-chart.ts` และ `tests/helpers/chart.ts` แล้วรัน `npx prisma generate` ไม่รัน `prisma migrate`

- [x] **Step 4: ยังไม่รันเทสฐานข้อมูล**

เทสของงานนี้ผ่านเมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทส ก่อนหน้านั้นถือว่ายังไม่ตรวจ

### Task 2: โมดูลประมูลและบริจาค

**Files:**
- Delete: `src/modules/auction/internal/clearings.ts`
- Modify: `src/modules/auction/index.ts`
- Modify: `src/modules/auction/internal/types.ts`
- Modify: `src/modules/auction/internal/errors.ts`
- Modify: `src/modules/auction/internal/payments.ts`
- Modify: `src/modules/auction/internal/balance.ts`
- Modify: `src/modules/donations/internal/types.ts`
- Modify: `src/modules/donations/internal/errors.ts`
- Modify: `src/modules/donations/internal/donations.ts`
- Modify: `tests/helpers/auction.ts`
- Test: `tests/auction/payments.test.ts`
- Test: `tests/auction/flow.test.ts`
- Test: `tests/donations/donations.test.ts`
- Delete: `tests/auction/clearings.test.ts`

**Interfaces:**
- Consumes: schema จาก Task 1
- Produces: `PaymentMethod` และ `DonationMethod` เป็น `"cash" | "transfer"` ไม่มี `auction.cheques` ไม่ส่งออก `ChequeRow`, `ClearingAction`, `ClearingDetail` ลบรหัส `CHEQUE_CLEARED`, `ALREADY_CLEARED`, `CLEARED_BEFORE_OPENING` และ `DonationErrorCode` ที่เป็น `DATE_ORDER` กับ `CHEQUE_CLEARED`

- [x] **Step 1: ปรับเทสให้ตรงสเปก**

ลบเทสที่รับเช็คและเทสเรียกเก็บ เก็บเทสที่การโอนไม่มีหลักฐานแล้วถูกปฏิเสธ เก็บเทสที่รับชำระเงินสดต้องมีบัญชีเงิน และเทสที่บริจาคเงินสดบันทึกได้โดยไม่ผูกบัญชี เพิ่มเทสว่าโมดูลปฏิเสธวิธี `cheque` ก่อนลงฐานข้อมูล

- [x] **Step 2: ลบกิ่งเช็คในโมดูล**

`payments.ts` รับเฉพาะเงินสดและโอน ทั้งคู่เดบิตบัญชีเงินที่เลือก ไม่สร้างแถวเช็ค และไม่ตรวจการเรียกเก็บตอนขอยกเลิก `donations.ts` ลบกิ่ง `CHEQUE_PENDING` และกิ่งที่ยกเลิกไม่ได้เพราะเช็คเรียกเก็บแล้ว `balance.ts` ไม่สอบถามการเรียกเก็บ ลบ `clearings.ts` และวัตถุ `cheques` ใน `auction`

- [x] **Step 3: ยังไม่รันเทสฐานข้อมูล**

เหมือน Task 1

### Task 3: โมดูลรายจ่าย

**Files:**
- Modify: `src/modules/expenses/internal/types.ts`
- Modify: `src/modules/expenses/internal/pay.ts`
- Modify: `src/modules/expenses/internal/read.ts`
- Modify: `src/app/(app)/app/(guarded)/expenses/actions.ts`
- Test: `tests/expenses/approve-pay.test.ts`

**Interfaces:**
- Consumes: `PaymentMethod` ของรายจ่ายจากไฟล์ types ของโมดูลนี้
- Produces: `PaymentInput` มี `paidOn`, `financialAccountId`, `method: "cash" | "transfer"` ไม่มี `chequeNo` และ `chequeDate` รายละเอียดรายจ่ายที่อ่านกลับไม่มีสองฟิลด์นี้

- [x] **Step 1: ปรับเทสจ่ายเงิน**

ลบเคสเช็ค คงเคสที่โอนไม่มีหลักฐานแล้วได้ `PAYMENT_PROOF_REQUIRED` เพิ่มเคสที่ `method` นอก `cash` และ `transfer` ถูกปฏิเสธ

- [x] **Step 2: ตัดเช็คออกจาก `pay.ts` และชนิดที่เกี่ยวข้อง**

`pay` ตรวจวิธีจ่ายเป็นสองค่า บันทึกวันที่จ่ายกับบัญชีเงิน และไม่เขียนคอลัมน์เช็ค action ใช้ `z.enum(["cash", "transfer"])`

- [x] **Step 3: ยังไม่รันเทสฐานข้อมูล**

เหมือน Task 1

### Task 4: หน้าจอ

**Files:**
- Delete: `src/app/(app)/app/(guarded)/auction/cheques/page.tsx`
- Delete: `src/app/(app)/app/(guarded)/auction/cheques/[id]/clear/page.tsx`
- Delete: `src/app/(app)/app/(guarded)/auction/cheques/[id]/clear/ClearingForm.tsx`
- Delete: `src/app/(app)/app/(guarded)/auction/clearings/[id]/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/income/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/labels.ts`
- Modify: `src/app/(app)/app/(guarded)/auction/actions.ts`
- Modify: `src/app/(app)/app/(guarded)/auction/describe.ts`
- Modify: `src/app/(app)/app/(guarded)/auction/sales/[id]/pay/PaymentForm.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/payments/[id]/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/payments/[id]/edit/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/receipts/[id]/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/auction/donations/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/expenses/labels.ts`
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/page.tsx`
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/pay/PayWizard.tsx`
- Modify: `src/app/(app)/app/(guarded)/field-labels.ts`
- Modify: `src/app/(app)/app/(guarded)/domain-messages.ts`
- Test: `tests/ui/auction-payment-form.test.tsx`
- Test: `tests/ui/pay-wizard.test.tsx`
- Test: `tests/ui/domain-messages.test.ts`
- Test: `tests/ui/auction-home.test.tsx`
- Test: `tests/ui/auction-receipt.test.tsx`
- Delete: `tests/ui/auction-cheques.test.tsx`

**Interfaces:**
- Consumes: ชนิดจาก Task 2 และ Task 3
- Produces: `PAYMENT_METHODS` และป้ายวิธีจ่ายของรายจ่ายมีสองรายการ ข้อความหลักฐานตามสเปก `AUCTION_RECORD_TYPES` ไม่มี `cheque_clearing`

- [x] **Step 1: ปรับเทสหน้าจอ**

ฟอร์มรับชำระและตัวช่วยจ่ายรายจ่ายไม่แสดงคำว่าเช็ค และเลือกได้สองวิธี หน้าแรกประมูลไม่ลิงก์ไป `/app/auction/cheques` ข้อความ `PAYMENT_PROOF_REQUIRED` ตรงสเปก ลบเทสหน้าเช็ค

- [x] **Step 2: รันเทสที่ไม่ใช้ฐานข้อมูลให้ล้มก่อนลงมือ**

ใช้คอนฟิก Vitest ชั่วคราวที่ไม่มี `globalSetup` กับ `tests/ui/auction-payment-form.test.tsx`, `tests/ui/pay-wizard.test.tsx` และ `tests/ui/domain-messages.test.ts` แล้วลบคอนฟิกนั้น `tests/ui/auction-home.test.tsx` ใช้ฐานข้อมูล ยังไม่รัน

- [x] **Step 3: แก้หน้าจอตามสเปกหัวข้อ "หน้าที่หาย" และ "วิธีรับและวิธีจ่าย"**

ลบการ์ดเช็ค ช่องเช็ค และหน้าเช็ค โฟลเดอร์ที่ว่างให้ลบด้วย คิวใช้ `describe.ts` โดยไม่มีชนิดเรียกเก็บเช็ค

- [x] **Step 4: รันเทสชุดเดียวกับ Step 2 ให้ผ่าน**

### Task 5: เอกสารที่ยังค้าง

**Files:**
- Modify: `DOC.MD`
- Modify: `design-system/pungtaokong/pages/auction.md`
- Modify: `design-system/pungtaokong/pages/expenses.md`
- Modify: `docs/adr/0005-expense-review-then-pay.md`

`GLOSSARY.md`, `docs/adr/0011-no-cheques.md` และ `docs/design/no-cheques.md` เขียนไว้แล้วตอนตกลงขอบเขต

- [x] **Step 1: ตัดเช็คออกจากเอกสารที่ผู้ใช้ยังอ่านเป็นกติกาปัจจุบัน**

ใน `DOC.MD` เอาแถวช่องทางเช็คออกจากตารางบริจาค ในหน้าดีไซน์ประมูล วิธีรับเหลือเงินสดกับโอน และลบหัวข้อเช็คและการเรียกเก็บ ในหน้าดีไซน์รายจ่าย `RadioCards` เหลือเงินสดกับโอน และหลักฐานบังคับเฉพาะการโอน ใน ADR 0005 เปลี่ยน "หลักฐานการโอนหรือเช็ค" เป็น "หลักฐานการโอน"

- [x] **Step 2: ค้นคำว่าเช็คที่เหลือ**

ค้น `cheque` และ `เช็ค` ใน `src` กับ `tests` ต้องไม่เหลือ นอกเอกสารประวัติที่ข้อจำกัดส่วนกลางยกเว้นไว้

### Task 6: ตรวจก่อนส่งมอบ

- [x] **Step 1: รัน `npm run lint` และ `npm run build`**

ทั้งคู่ต้องจบโดยไม่มี error `build` ไม่แตะฐานข้อมูล

- [x] **Step 2: รันเทสที่ไม่ใช้ฐานข้อมูลด้วยคอนฟิกชั่วคราวที่ไม่มี `globalSetup` แล้วลบคอนฟิก**

อย่างน้อยไฟล์ใน Task 4 Step 2

- [x] **Step 3: รายงานสิ่งที่ยังไม่รัน**

migration และเทสฐานข้อมูลยังไม่รันจนกว่าผู้ใช้สั่ง ไม่เปิดเบราว์เซอร์ข้ามขั้นตอนล็อกอิน ไม่ merge จนกว่าผู้ใช้ยืนยัน
