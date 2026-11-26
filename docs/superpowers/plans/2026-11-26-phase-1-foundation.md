# Phase 1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: ใช้ `/implement` (หนึ่งงานต่อหนึ่ง task) หรือ `/implement-spec` (หลาย task) ตาม `ai-workflow.mdc` และใช้ `tdd` ทุก task ขั้นตอนใช้ checkbox (`- [ ]`) ติดตามผล

**Goal:** สร้างฐานของระบบที่ทุกฟีเจอร์การเงินต้องพึ่ง: โปรเจกต์ Next.js, ฐานข้อมูลที่บังคับกฎการเงิน, audit log, เลขที่เอกสาร, สมุดรายวัน, ตัวตนและสิทธิ์, การตั้งค่า, และ approval flow ทั้งหมดทดสอบผ่าน Interface ของโมดูล

**Architecture:** แอป Next.js เดียว โมดูลใน `src/modules/<name>/` เปิดเฉพาะ `index.ts` ทุกคำสั่งรับ `tx` (Prisma transaction) และทำงานในหนึ่ง transaction กฎการเงินหลักถูกบังคับด้วย trigger ใน migration (ADR-0002)

**Tech Stack:** Next.js 16, React 19, TypeScript, Prisma 7 (+ `@prisma/adapter-pg`), PostgreSQL, Better Auth, Zod, decimal.js, Vitest

**Spec:** `docs/design/phase-1-design.md`, `GLOSSARY.md`, `docs/adr/0001-*.md`, `docs/adr/0002-*.md`, `DOC.MD`

## ชุดแผนของ Phase 1

ขอบเขต Phase 1 ครอบคลุมหลายระบบย่อย จึงแยกเป็นแผนที่ส่งมอบซอฟต์แวร์ที่ทดสอบได้ทีละชุด แผนนี้คือชุดที่ 1:

1. **Foundation (แผนนี้):** โมดูล `audit`, `numbering`, `ledger`, `identity`, `settings`, `approval` + โครงโปรเจกต์ ไม่มีหน้าจอ
2. UI shell: หน้าแรกสาธารณะ `/` (ชื่อมูลนิธิ + ปุ่ม "เข้าสู่ระบบ" ไม่มีข้อมูลการเงิน), `/login` (passkey + รหัสผ่าน + TOTP), หลังบ้านที่ `/app/*` ที่ layout เรียก `requireActor` แล้วส่งไป `/login` เมื่อไม่มี session, layout ทัชสกรีนสำหรับผู้สูงอายุตาม `MASTER.md` (ปุ่ม 56px, ตัวอักษร 20px, wizard, ปรับขนาดตัวอักษรได้), จัดการผู้ใช้/หมวดหมู่/ผังบัญชี/วงเงิน, เลือก UI stack, เขียน page override ของฟอร์มและคิวอนุมัติ
3. `treasury` + `auction` (บัญชีเงิน, วัตถุประสงค์, โอน, ยอดยกมา, ยอดขาย, รับชำระ, ลูกหนี้, เช็ค, หนี้สูญ, กลับรายการ)
4. `donations` + `documents` (บริจาค, ไฟล์แนบ, ใบรับเงิน)
5. `expenses` (ร่าง→จ่าย, ย้อนหลัง, ตรวจเอกสารซ้ำ)
6. `reports` + `notifications` + Dashboard

แต่ละชุดมีแผนของตัวเอง เขียนเมื่อชุดก่อนหน้าเสร็จ

## Global Constraints

- เงิน: `numeric(18,2)` ใน DB; ในโค้ดใช้ `Decimal` จาก `decimal.js` ส่งเข้า Prisma เป็น string `.toFixed(2)`; **ห้าม** `number`/float กับยอดเงิน; ไม่มีคอลัมน์สกุลเงิน (THB เท่านั้น)
- ทุกตารางใช้ UUID เป็น PK; เหตุการณ์เป็น `timestamptz`; วันที่ทางธุรกิจเป็น `date` ตามเวลา `Asia/Bangkok`
- ห้ามแก้/ลบ `journal_entries`, `journal_lines`, `audit_logs`, `approval_steps` (trigger ที่ฐานข้อมูล รวม TRUNCATE)
- migration: ไฟล์ใหม่เท่านั้น ห้ามแก้ไฟล์เดิม อยู่ที่ `prisma/migrations/` ใช้ `prisma migrate dev --create-only` แล้วเติม SQL มือ
- **ห้ามรันอะไรกับฐานข้อมูลจนกว่าผู้ใช้สั่ง** (ดูเกต G1 ใน Task 3) ห้ามอ่านหรือแสดงค่าใน `.env*` ห้าม commit `.env*`
- เลขที่เอกสาร: `PREFIX-YYYY-NNNN` (ปี ค.ศ. ตามเวลาไทย, ลำดับ 4 หลัก, แยกลำดับต่อชนิดต่อปี, ออกตอน Post, ไม่มีช่องว่าง)
- ไม่มีข้อมูลการเงินเปิดสาธารณะ: ทุกหน้าและ route ของหลังบ้านอยู่ใต้ `/app` และต้องผ่าน `requireActor` (หน้า `/` และ `/login` เป็นหน้าสาธารณะเดียว)
- Interface ข้ามโมดูลผ่าน `src/modules/<name>/index.ts` เท่านั้น
- ศัพท์ในโค้ด/เทสอิง `GLOSSARY.md`

## Review Focus

1. ยอดเงินรูปแบบแปลก: `12.345`, `1e3`, `""`, `"-5"`, ค่า `number` → ต้องถูกปฏิเสธ ไม่ปัดเศษเงียบ (Task 2)
2. เวลา 23:59 ของ 31 ธ.ค. ตามเวลาไทย (ตรงกับ 16:59 UTC) ต้องได้เลขที่ของปีเดิม และ 00:00 วันที่ 1 ม.ค. ได้ปีใหม่ (Task 4)
3. ผู้ใช้คนเดียวถือบทบาท maker+checker+approver ต้องตรวจรายการตัวเองไม่ได้ และอนุมัติรายการที่ตัวเองตรวจรอบเดียวกันไม่ได้ (Task 9)
4. แก้วงเงินอนุมัติหลังเปิดรายการแล้ว ต้องไม่เปลี่ยนเงื่อนไขของรายการที่เปิดอยู่ (Task 9)
5. SQL ตรงที่ `UPDATE`/`DELETE`/`TRUNCATE` ตาราง journal และ audit ต้องล้มเหลว และกลับรายการซ้ำหรือกลับรายการของรายการกลับรายการต้องล้มเหลว (Tasks 3, 5)

---

## โครงสร้างไฟล์

```
package.json, tsconfig.json, vitest.config.ts, eslint config, prisma.config.ts, .env.example
prisma/schema.prisma, prisma/migrations/*, prisma/seed.ts
src/lib/{db.ts, money.ts, time.ts}
src/modules/audit/{index.ts, internal/*}
src/modules/numbering/{index.ts, internal/*}
src/modules/ledger/{index.ts, internal/*}
src/modules/identity/{index.ts, internal/*}
src/modules/settings/{index.ts, internal/*}
src/modules/approval/{index.ts, internal/*}
src/app/api/auth/[...all]/route.ts
tests/helpers/{db.ts, global-setup.ts}
tests/{lib,audit,numbering,ledger,identity,settings,approval}/*.test.ts
```

---

### Task 1: โครงโปรเจกต์และเครื่องมือตรวจ

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, ESLint config, `.env.example`, `src/app/layout.tsx`, `src/app/page.tsx`
- Modify: `.gitignore` (เพิ่ม `.env*` ยกเว้น `.env.example`, `node_modules`, `.next`, `src/generated`), `.cursor/rules/ai-workflow.mdc` (บรรทัด "การตรวจ")
- Test: `tests/lib/smoke.test.ts`

**Interfaces:**
- Produces: สคริปต์ `npm run lint`, `npm run build`, `npm test` (Vitest, alias `@` → `src`)

- [ ] **Step 1:** สร้าง Next.js (App Router, TypeScript, `src/`, ไม่ใช้ Tailwind เพราะยังไม่เลือก UI stack, import alias `@/*`) ด้วย `npx create-next-app@latest` ถ้า CLI ปฏิเสธเพราะโฟลเดอร์ไม่ว่าง ให้เขียนไฟล์เองโดยเลือกเวอร์ชัน `next@16`, `react@19`
- [ ] **Step 2:** ติดตั้ง `prisma@7.10.1 @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 pg better-auth zod decimal.js` และ dev `vitest @types/pg` ปักเวอร์ชันของ Prisma ทั้งสามให้ตรงกัน ถ้า `npm install` หรือ build ล้มเพราะเวอร์ชัน TypeScript/Next ให้หยุดและรายงาน ไม่ถอยเวอร์ชันเงียบๆ
- [ ] **Step 3:** เขียนเทส `tests/lib/smoke.test.ts` ชื่อ `vitest runs` ที่ `expect(1 + 1).toBe(2)` เพื่อยืนยันว่า Vitest ทำงาน (alias `@` ตรวจใน Task 2 ผ่านการ import `@/lib/money`) ลบไฟล์นี้ใน Task 2 ขั้นที่ 6 เมื่อมีเทสจริงแล้ว
- [ ] **Step 4:** ตั้ง `npm run lint` = ESLint ทั้งโปรเจกต์, `npm test` = `vitest run`
- [ ] **Step 5:** รัน `npm run lint`, `npm run build`, `npm test`
  Expected: ทั้งสามผ่าน
- [ ] **Step 6:** แก้บรรทัด "การตรวจ" ใน `.cursor/rules/ai-workflow.mdc` เป็น `lint: npm run lint, build: npm run build, test: npm test` (เทสที่ต้องใช้ฐานข้อมูลอยู่ภายใต้เกต G1)
- [ ] **Step 7: Commit** `chore: scaffold Next.js, Vitest, Prisma tooling`

---

### Task 2: `lib/money` และ `lib/time`

**Files:**
- Create: `src/lib/money.ts`, `src/lib/time.ts`
- Test: `tests/lib/money.test.ts`, `tests/lib/time.test.ts`

**Interfaces:**
- Produces:
  - `parseMoney(input: string): Decimal` — รับสตริงทศนิยมไม่เกิน 2 ตำแหน่ง ค่า `>= 0`; โยน `MoneyError` ถ้าไม่ใช่ string, ว่าง, มีเลขชี้กำลัง, ทศนิยมเกิน 2 ตำแหน่ง, หรือติดลบ
  - `toDb(d: Decimal): string` — `d.toFixed(2)`
  - `sumMoney(items: Decimal[]): Decimal`
  - `formatThb(d: Decimal): string` — เช่น `"1,234.50"`
  - `bangkokYear(at: Date): number`, `bangkokDate(at: Date): string` (`YYYY-MM-DD`)
  - `class MoneyError extends Error`

- [ ] **Step 1: เทสเงิน** ชื่อและ assertion: `parses "1234.50"`; `sumMoney([0.1, 0.2]) equals "0.30"` (สร้างจาก `parseMoney("0.10")`, `parseMoney("0.20")`); `formatThb(parseMoney("1234.5")) === "1,234.50"`; `rejects` สำหรับ `"12.345"`, `"1e3"`, `""`, `"-5"`, `" 5"`, และค่า `number` (cast เป็น `any`) ด้วย `MoneyError`
- [ ] **Step 2: เทสเวลา** `bangkokYear(new Date("2026-12-31T16:59:59Z")) === 2026`, `bangkokYear(new Date("2026-12-31T17:00:00Z")) === 2027`, `bangkokDate(new Date("2026-12-31T17:00:00Z")) === "2027-01-01"`
- [ ] **Step 3:** รัน `npx vitest run tests/lib` Expected: FAIL (module ไม่พบ)
- [ ] **Step 4:** Implement ทั้งสองไฟล์ ใช้ regex `^\d+(\.\d{1,2})?$` ก่อนสร้าง `Decimal`; เวลาใช้ `Intl.DateTimeFormat` เขตเวลา `Asia/Bangkok`
- [ ] **Step 5:** รัน `npx vitest run tests/lib` Expected: PASS
- [ ] **Step 6:** ลบ `tests/lib/smoke.test.ts` (ถูกแทนด้วยเทสจริง)
- [ ] **Step 7: Commit** `feat(lib): money and Bangkok time helpers`

---

### Task 3: ฐานข้อมูลฐาน, harness เทส และโมดูล `audit`

**Files:**
- Create: `prisma.config.ts`, `prisma/schema.prisma` (generator `prisma-client` output `src/generated/prisma`, model `AuditLog`), migration `*_audit_logs/migration.sql`, `src/lib/db.ts`, `tests/helpers/db.ts`, `tests/helpers/global-setup.ts`, `src/modules/audit/index.ts`, `src/modules/audit/internal/*`
- Modify: `vitest.config.ts` (globalSetup, อ่าน `.env.test` ผ่าน loader ที่ไม่พิมพ์ค่า)
- Test: `tests/audit/audit.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/db.ts`: `type Tx`; `prisma`; `withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>`
  - `tests/helpers/db.ts`: `withRollback(fn: (tx: Tx) => Promise<void>): Promise<void>` (รัน `fn` แล้วย้อนกลับเสมอ)
  - `type AuditEvent = { actorId: string | null; entityType: string; entityId: string; action: string; before?: unknown; after?: unknown; reason?: string; ip?: string; userAgent?: string; approvalCaseId?: string }`
  - `audit.record(tx: Tx, e: AuditEvent): Promise<{ id: string }>`
  - `audit.list(tx: Tx, f: { entityType?: string; entityId?: string; actorId?: string; from?: Date; to?: Date; limit?: number }): Promise<AuditRow[]>`

**เกต G1 (ต้องผ่านก่อนเริ่มขั้นที่ต้องใช้ฐานข้อมูล):** ผู้ใช้สั่งให้ใช้ฐานข้อมูลท้องถิ่นชื่อ `pungtaokong` (ไม่ใช้ชื่อ `_test` เพราะฐานจริงจะอยู่เครื่องอื่น) และสร้างไฟล์ `.env.test` ที่มี `TEST_DATABASE_URL` เอง ผู้ลงมือห้ามอ่านหรือแสดงค่าในไฟล์ `global-setup.ts` ต้องปฏิเสธการรันถ้า host ไม่ใช่ `localhost`/`127.0.0.1` หรือชื่อฐานไม่ใช่ `pungtaokong` และไม่ลงท้าย `_test`

- [ ] **Step 1:** เขียน `prisma.config.ts` และ `schema.prisma` (Prisma 7 ต้องใช้ driver adapter `@prisma/adapter-pg` และ generator `prisma-client` ตรวจเอกสาร Prisma 7 ก่อนเขียน); `AuditLog`: `id uuid`, `actorId uuid?`, `entityType`, `entityId`, `action`, `before Json?`, `after Json?`, `reason?`, `ip?`, `userAgent?`, `approvalCaseId uuid?`, `at timestamptz default now()`
- [ ] **Step 2:** สร้าง migration ด้วย `prisma migrate dev --create-only --name audit_logs` (ผ่านเกต G1) แล้วเติม SQL: trigger `BEFORE UPDATE OR DELETE` และ `BEFORE TRUNCATE` บน `audit_logs` ที่ `RAISE EXCEPTION 'audit_logs is append-only'`
- [ ] **Step 3: เทส** `tests/audit/audit.test.ts`: `record then list returns the event with actor and reason`; `list filters by entityType and entityId`; `raw UPDATE on audit_logs fails with "append-only"`; `raw DELETE fails`; `raw TRUNCATE fails` (ใช้ `tx.$executeRawUnsafe` ใน `withRollback` และ `expect(...).rejects.toThrow(/append-only/)`)
- [ ] **Step 4:** รันเทส Expected: FAIL
- [ ] **Step 5:** Implement `audit.record` และ `audit.list` เป็นการเขียน/อ่าน `AuditLog` ผ่าน `tx`
- [ ] **Step 6:** รัน `npx vitest run tests/audit` Expected: PASS
- [ ] **Step 7: Commit** `feat(audit): append-only audit log with DB triggers`

---

### Task 4: โมดูล `numbering`

**Files:**
- Create: migration `*_doc_counters/migration.sql`, `src/modules/numbering/index.ts`, `src/modules/numbering/internal/*`
- Modify: `prisma/schema.prisma` (model `DocCounter`: `docType`, `year`, `lastSeq`, unique `(docType, year)`)
- Test: `tests/numbering/numbering.test.ts`

**Interfaces:**
- Produces:
  - `type DocType = 'AUC' | 'SAL' | 'PAY' | 'DON' | 'EXP' | 'TRF' | 'RCT' | 'WOF' | 'REV' | 'OPN'`
  - `numbering.next(tx: Tx, docType: DocType, at: Date): Promise<{ number: string; year: number; seq: number }>`
  - `AUC` และ `EXP` ตาม `DOC.MD`; อีกแปดคำนำหน้าเป็นข้อเสนอที่ผู้ใช้ต้องยืนยัน (ดูท้ายแผน)

- [ ] **Step 1: เทส** `formats as PREFIX-YYYY-NNNN` (`EXP-2026-0001`); `increments per type and year independently`; `uses Bangkok year at boundary` (`2026-12-31T16:59:59Z` → 2026, `2026-12-31T17:00:00Z` → 2027, ใช้ปีไกล เช่น 2090/2091 เพื่อไม่ชนข้อมูลเดิม); `rolled-back transaction does not consume a number` (สอง transaction จริง: อันแรกขอเลขแล้ว throw ย้อนกลับ อันที่สองต้องได้ seq เดิม); `20 concurrent transactions get 1..20 with no duplicates or gaps` (`Promise.all`, ปีไกลที่ไม่ซ้ำต่อการรัน เช่น 3000 + สุ่ม)
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement ด้วย `INSERT … ON CONFLICT (doc_type, year) DO UPDATE SET last_seq = doc_counters.last_seq + 1 RETURNING last_seq` ผ่าน `$queryRaw` ในโมดูล แถวถูกล็อกจนจบ transaction จึงไม่มีช่องว่าง
- [ ] **Step 4:** รัน `npx vitest run tests/numbering` Expected: PASS
- [ ] **Step 5: Commit** `feat(numbering): gapless per-type per-year document numbers`

---

### Task 5: โมดูล `ledger`

**Files:**
- Create: migration `*_ledger/migration.sql`, `src/modules/ledger/index.ts`, `src/modules/ledger/internal/*`
- Modify: `prisma/schema.prisma` (`Account`, `JournalEntry`, `JournalLine`)
- Test: `tests/ledger/ledger.test.ts`

**Interfaces:**
- Consumes: `audit.record`, `Decimal`/`toDb`, `bangkokDate`
- Produces:
  - `type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'`
  - `type LedgerLine = { accountKey: string; debit?: string; credit?: string; financialAccountId?: string; purposeId?: string }`
  - `type PostEntryInput = { sourceType: string; sourceId: string; occurredOn: string; memo?: string; lines: LedgerLine[] }`
  - `ledger.createAccount(tx, a: { key: string; code: string; name: string; type: AccountType }, actorId: string): Promise<{ id: string }>`
  - `ledger.deactivateAccount(tx, key: string, actorId: string, reason: string): Promise<void>`
  - `ledger.postEntry(tx, input: PostEntryInput, actorId: string): Promise<{ entryId: string }>`
  - `ledger.reverseEntry(tx, r: { entryId: string; occurredOn: string; reason: string; actorId: string }): Promise<{ entryId: string }>`
  - `ledger.balanceOf(tx, f: { accountKey?: string; financialAccountId?: string; purposeId?: string | null; asOf?: string }): Promise<Decimal>` — เดบิต−เครดิต; `purposeId: null` หมายถึงเงินทั่วไป, `undefined` หมายถึงไม่กรอง
  - `class LedgerError extends Error { code: 'UNBALANCED' | 'LINE_INVALID' | 'ACCOUNT_NOT_FOUND' | 'ACCOUNT_INACTIVE' | 'NOT_FOUND' | 'ALREADY_REVERSED' | 'CANNOT_REVERSE_REVERSAL' | 'REASON_REQUIRED' }`
- `financialAccountId` และ `purposeId` เป็น uuid ไม่มี FK ในแผนนี้ (ตารางอยู่แผนที่ 3 ซึ่งจะเพิ่ม FK ด้วย migration ใหม่)

- [ ] **Step 1: migration** `prisma migrate dev --create-only --name ledger` แล้วเติม SQL: `journal_entries.reverses_id` มี unique index (partial `WHERE reverses_id IS NOT NULL`); `CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0))` บน `journal_lines`; trigger ห้าม UPDATE/DELETE/TRUNCATE ทั้งสองตาราง; deferred constraint trigger ตรวจ `SUM(debit) = SUM(credit)` ต่อ entry
- [ ] **Step 2: เทส** `postEntry stores balanced entry and balanceOf reflects it` (ตัวอย่าง `DOC.MD`: ยอดขาย 50,000 Dr `AUCTION_RECEIVABLE` Cr `AUCTION_REVENUE`; รับชำระ 30,000 และ 20,000 → `balanceOf({accountKey:'AUCTION_RECEIVABLE'})` เท่ากับ `0.00`); `rejects unbalanced entry with UNBALANCED`; `rejects line with both debit and credit with LINE_INVALID`; `rejects unknown and inactive account`; `reverseEntry negates every line and nets balance to zero`; `reversing twice fails ALREADY_REVERSED`; `reversing a reversal fails CANNOT_REVERSE_REVERSAL`; `raw UPDATE/DELETE/TRUNCATE on journal_lines fails`; `DB rejects unbalanced entry even when inserted with raw SQL` (insert ตรง แล้ว `SET CONSTRAINTS ALL IMMEDIATE` ต้อง throw); `balanceOf filters by purposeId null vs specific`
- [ ] **Step 3:** รันเทส Expected: FAIL
- [ ] **Step 4:** Implement ตรวจ `UNBALANCED`/`LINE_INVALID` ในโค้ดก่อนเขียน (ข้อความชัดเจน) และลง audit ทุก `createAccount`/`deactivateAccount`/`postEntry`/`reverseEntry`; `reverseEntry` สร้าง entry ใหม่กลับข้างทุกบรรทัด ตั้ง `reverses_id`
- [ ] **Step 5:** รัน `npx vitest run tests/ledger` Expected: PASS
- [ ] **Step 6: Commit** `feat(ledger): immutable double-entry journal with reversal`

---

### Task 6: `identity` — สิทธิ์ (pure)

**Files:**
- Create: `src/modules/identity/index.ts`, `src/modules/identity/internal/permissions.ts`
- Test: `tests/identity/permissions.test.ts`

**Interfaces:**
- Produces:
  - `type Role = 'maker' | 'checker' | 'approver' | 'finance_admin' | 'board' | 'system_admin'`
  - `type Actor = { id: string; roles: Role[]; approverTier?: number }`
  - `type Permission = 'record.create' | 'record.review' | 'record.approve' | 'record.post' | 'report.view' | 'report.view.limited' | 'audit.view' | 'settings.manage' | 'users.manage' | 'chart.manage' | 'treasury.manage' | 'account.view_full_number'`
  - `can(actor: Actor, p: Permission): boolean`
  - `requiresTwoFactor(roles: Role[]): boolean` — จริงเมื่อมี `approver` หรือ `system_admin`

เมทริกซ์: maker → `record.create`, `record.post`, `report.view.limited`; checker → `record.review`, `report.view`; approver → `record.approve`, `report.view`; finance_admin → `record.post`, `report.view`, `chart.manage`, `treasury.manage`, `account.view_full_number`; board → `report.view`, `audit.view`; system_admin → `users.manage`, `settings.manage` เท่านั้น (ไม่มีสิทธิ์การเงินโดยตำแหน่ง)

- [ ] **Step 1: เทส** table-driven ทุกบทบาทต่อทุกสิทธิ์ตามเมทริกซ์; `system_admin alone cannot create, review, approve or post`; `actor with several roles gets the union`; `requiresTwoFactor true for approver and system_admin, false for maker/checker/board/finance_admin`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement เป็นตารางค่าคงที่ ไม่ใช้ฐานข้อมูล
- [ ] **Step 4:** รัน `npx vitest run tests/identity/permissions.test.ts` Expected: PASS
- [ ] **Step 5: Commit** `feat(identity): role permission matrix`

---

### Task 7: `identity` — Better Auth และการกำหนดบทบาท

**Files:**
- Create: migration `*_identity/migration.sql`, `src/modules/identity/internal/auth.ts`, `src/modules/identity/internal/roles.ts`, `src/app/api/auth/[...all]/route.ts`
- Modify: `prisma/schema.prisma` (ตารางของ Better Auth + `UserRole`: `userId`, `role`, `approverTier?`, unique `(userId, role)`), `src/modules/identity/index.ts`
- Test: `tests/identity/roles.test.ts`

**Interfaces:**
- Consumes: `audit.record`, `can`
- Produces:
  - `identity.assignRoles(tx, by: Actor, userId: string, roles: { role: Role; approverTier?: number }[], reason: string): Promise<void>` — ต้องมี `users.manage`; ลง audit (ก่อน/หลัง); `approverTier` ต้องเป็นจำนวนเต็ม ≥ 1 เมื่อ role เป็น `approver`
  - `identity.resolveActor(tx, userId: string): Promise<Actor>`
  - `identity.requireActor(headers: Headers): Promise<Actor>` — โยน `IdentityError` code `UNAUTHENTICATED` หรือ `TWO_FACTOR_REQUIRED`
  - `class IdentityError extends Error { code: 'UNAUTHENTICATED' | 'TWO_FACTOR_REQUIRED' | 'FORBIDDEN' | 'SELF_GRANT' | 'TIER_REQUIRED' | 'REASON_REQUIRED' | 'DUPLICATE_ROLE' | 'USER_NOT_FOUND' }`
- สมัครเองปิด (`disableSignUp`) ผู้ดูแลระบบสร้างบัญชีเท่านั้น (หน้าสร้างผู้ใช้อยู่ในแผนที่ 2); เทสสร้างผู้ใช้ตรงผ่านฐานข้อมูล
- **ผลตรวจเอกสาร Better Auth (ผู้ใช้เลือกแนวทางแล้ว):** id เป็น UUID ได้ (`generateId`); passkey อยู่ในแพ็กเกจแยก `@better-auth/passkey`; session ไม่บันทึกวิธียืนยันตัวตน และ 2FA บังคับเฉพาะการเข้าด้วยรหัสผ่านของผู้ที่เปิด TOTP ดังนั้น `requireActor` บังคับให้ approver และ `system_admin` ต้องเปิด TOTP (`twoFactorEnabled`) เสมอ
- `assignRoles` แทนที่บทบาททั้งชุด; `SELF_GRANT` เมื่อผู้ให้เพิ่มบทบาทอื่นนอกจาก `system_admin` แก่ตัวเอง; ตารางของ Better Auth ใช้ชื่อ `users`, `sessions`, `auth_accounts` (ไม่ชนกับผังบัญชี `accounts`), `verifications`, `passkeys`, `two_factors`
- ส่วนที่ไม่แตะ Better Auth อยู่ที่ `@/modules/identity` ส่วนที่ต้องใช้ session (`auth`, `requireActor`) อยู่ที่ `@/modules/identity/server` เพื่อให้โมดูล pure (เช่น `approval/decide`) ไม่ดึงฐานข้อมูลเข้ามา

- [ ] **Step 1:** ตั้ง Better Auth (`prismaAdapter`, `emailAndPassword`, ปลั๊กอิน `passkey` เป็นวิธีหลัก และ `twoFactor` (TOTP) เป็นทางสำรอง ตาม `MASTER.md` หัวข้อ Sign-in) และให้ id ของผู้ใช้เป็น **UUID** ตามกฎโปรเจกต์ ผู้อนุมัติและ `system_admin` ถือว่าผ่านเงื่อนไข 2FA เมื่อเข้าสู่ระบบด้วย passkey หรือผ่าน TOTP ตรวจเอกสาร Better Auth ว่า session บอกวิธียืนยันตัวตนได้หรือไม่ ถ้าไม่ได้ ให้หยุดและถามผู้ใช้ ห้ามเดา ตรวจเอกสาร Better Auth ว่าตั้งค่าอย่างไร ถ้าทำให้เป็น UUID ไม่ได้ ให้หยุดและถามผู้ใช้ ห้ามใช้ id ชนิดอื่นเงียบๆ
- [ ] **Step 2:** `prisma migrate dev --create-only --name identity` (ผ่านเกต G1) ตรวจ SQL ที่ Prisma สร้าง ห้ามแก้ migration ที่มีอยู่
- [ ] **Step 3: เทส** `system_admin can assign roles and the change is audited`; `non system_admin gets FORBIDDEN`; `system_admin cannot grant themselves maker, checker or approver (SELF_GRANT)`; `approver role requires approverTier >= 1 (TIER_REQUIRED)`; `resolveActor returns roles and tier`; สร้างผู้ใช้ทดสอบผ่าน `auth.api.signUpEmail`
- [ ] **Step 4:** รันเทส Expected: FAIL
- [ ] **Step 5:** Implement `assignRoles`, `resolveActor`, `requireActor` (อ่าน session ผ่าน Better Auth; ถ้า `requiresTwoFactor(actor.roles)` และ session ยังไม่ผ่าน 2FA → `TWO_FACTOR_REQUIRED`) และ route handler `/api/auth/[...all]`
- [ ] **Step 6:** รัน `npx vitest run tests/identity`, `npm run lint`, `npm run build` Expected: ผ่านทั้งหมด (`requireActor` ตรวจผ่าน type-check และ build; การทดสอบ session จริงทำในแผนที่ 2 ที่มีหน้า login)
- [ ] **Step 7: Commit** `feat(identity): Better Auth with 2FA, role assignment`

---

### Task 8: โมดูล `settings`

**Files:**
- Create: migration `*_settings/migration.sql`, `src/modules/settings/index.ts`, `src/modules/settings/internal/*`
- Modify: `prisma/schema.prisma` (`Category`: `kind`, `name`, `parentId?`, `accountId`, `active`; `ApprovalLimitVersion`, `ApprovalLimit`)
- Test: `tests/settings/settings.test.ts`

**Interfaces:**
- Consumes: `audit.record`, `ledger` (ตรวจบัญชีมีอยู่ผ่าน interface), `can`
- Produces:
  - `settings.createCategory(tx, by: Actor, c: { kind: 'income' | 'expense'; name: string; parentId?: string; accountKey: string }): Promise<{ id: string }>` — ลึกได้ 2 ระดับ; ต้องมี `settings.manage`
  - `settings.deactivateCategory(tx, by: Actor, id: string, reason: string): Promise<void>` — ไม่มีฟังก์ชันลบ
  - `settings.listCategories(tx, f: { kind: 'income' | 'expense'; activeOnly?: boolean }): Promise<Category[]>`
  - `type LimitRow = { minAmount: string; maxAmount: string | null; minTier: number; requiredApprovals: number }`
  - `settings.replaceApprovalLimits(tx, by: Actor, rows: LimitRow[], reason: string): Promise<{ versionId: string }>` — สร้างเวอร์ชันใหม่ ไม่แก้เวอร์ชันเดิม; ช่วงต้องต่อเนื่อง เริ่มที่ `0.00`, ไม่ทับกัน, แถวสุดท้าย `maxAmount = null`; `requiredApprovals >= 1`
  - `settings.requirementFor(tx, amount: string, at: Date): Promise<{ minTier: number; requiredApprovals: number; limitVersionId: string }>`
  - `class SettingsError extends Error { code: 'FORBIDDEN' | 'REASON_REQUIRED' | 'DEPTH_EXCEEDED' | 'KIND_MISMATCH' | 'CATEGORY_NOT_FOUND' | 'LIMITS_INVALID' | 'NO_LIMITS' | 'ACCOUNT_NOT_FOUND' }`
  - ช่วงวงเงินเป็นแบบปิดทั้งสองด้าน ("ไม่เกิน 5,000 บาท" ตาม `DOC.MD`): แถวถัดไปเริ่มที่ `maxAmount + 0.01`; เวอร์ชันมีเลขลำดับ (`version`) และเวลา `createdAt`; trigger ห้ามแก้/ลบเวอร์ชันและแถววงเงิน
  - เพิ่ม `ledger.findAccount(tx, key)` (อ่านอย่างเดียว) เพื่อให้ `settings` ตรวจบัญชีผ่าน interface
- ระดับผู้อนุมัติ (`minTier`) เป็นข้อเสนอเพื่อรองรับ "สิทธิ์สูงกว่าอนุมัติแทนได้" ผู้ใช้ต้องยืนยัน (ดูท้ายแผน)

- [ ] **Step 1: เทส** `createCategory links to ledger account and audits`; `third level category fails DEPTH_EXCEEDED`; `deactivated category stays listed when activeOnly is false and hidden when true`; `replaceApprovalLimits rejects gap, overlap, non-zero start, last row bounded (LIMITS_INVALID)`; `requirementFor picks the row whose range contains the amount (boundary: 5000.00 vs 5000.01)`; `requirementFor uses the version effective at the given time`; `non system_admin gets FORBIDDEN`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement; `requirementFor` เลือกเวอร์ชันล่าสุดที่ `createdAt <= at`; โยน `NO_LIMITS` ถ้ายังไม่เคยตั้ง (ไม่เดาค่าเริ่มต้น)
- [ ] **Step 4:** รัน `npx vitest run tests/settings` Expected: PASS
- [ ] **Step 5: Commit** `feat(settings): categories and versioned approval limits`

---

### Task 9: โมดูล `approval`

**Files:**
- Create: migration `*_approval/migration.sql`, `src/modules/approval/index.ts`, `src/modules/approval/internal/decide.ts`, `src/modules/approval/internal/store.ts`
- Modify: `prisma/schema.prisma` (`ApprovalCase`: `recordType`, `recordId`, `path`, `status`, `round`, `makerId`, `amount`, `requirement Json?`, unique `(recordType, recordId)`; `ApprovalStep`: `caseId`, `round`, `action`, `actorId`, `reason?`, `at`)
- Test: `tests/approval/decide.test.ts`, `tests/approval/approval.test.ts`

**Interfaces:**
- Consumes: `Actor`, `can`, `settings.requirementFor`, `audit.record`
- Produces:
  - `type Path = 'A' | 'B'` (A: ตรวจแล้ว Post; B: ตรวจ → อนุมัติ → Post)
  - `type Status = 'draft' | 'pending_review' | 'pending_approval' | 'approved' | 'posted' | 'rejected' | 'cancelled'`
  - `type Action = 'submit' | 'review' | 'approve' | 'sendBack' | 'reject' | 'cancel' | 'post'`
  - `decide(input: { path: Path; status: Status; action: Action; actor: Actor; makerId: string; roundSteps: { action: Action; actorId: string }[]; requirement: { minTier: number; requiredApprovals: number } | null }): { ok: true; next: Status } | { ok: false; code: ApprovalErrorCode }`
  - `type ApprovalErrorCode = 'ILLEGAL_TRANSITION' | 'NOT_PERMITTED' | 'SAME_AS_MAKER' | 'SAME_AS_REVIEWER' | 'ALREADY_APPROVED' | 'TIER_TOO_LOW' | 'REASON_REQUIRED'`
  - `approval.open(tx, o: { recordType: string; recordId: string; path: Path; amount: string; makerId: string; at: Date }): Promise<{ caseId: string }>` — เส้นทาง B บันทึก `requirement` จาก `settings.requirementFor` ณ ตอนนี้ (snapshot) เส้นทาง A ไม่มี requirement
  - `approval.act(tx, a: { caseId: string; action: Action; actor: Actor; reason?: string }): Promise<{ status: Status; round: number }>` — ลง `ApprovalStep` และ audit; โยน `ApprovalError`
  - `approval.statusOf(tx, recordType: string, recordId: string): Promise<{ caseId: string; status: Status; round: number; path: Path } | null>`
  - `approval.listByStatus(tx, status: 'pending_review' | 'pending_approval'): Promise<ApprovalCaseRow[]>`
  - `class ApprovalError extends Error { code: ApprovalErrorCode | 'ALREADY_OPEN' | 'CASE_NOT_FOUND' }`
  - `open` สร้างเคสสถานะ `draft` รอบ 1; ร่างเป็นของ `makerId` ที่เปิดรายการ ผู้อื่น `submit` แทนไม่ได้ (`NOT_PERMITTED`); trigger ใน DB: `approval_steps` เพิ่มได้อย่างเดียว, เคสที่ `posted`/`rejected`/`cancelled` แก้ไม่ได้ และลบเคสไม่ได้

กฎของ `decide`:
- `submit`: จาก `draft` → `pending_review`; ต้อง `record.create`; ผู้ส่งเป็น maker ของรอบนั้น
- `review`: จาก `pending_review`; ต้อง `record.review`; `actor.id ≠ makerId`; เส้นทาง A → `posted`, เส้นทาง B → `pending_approval`
- `approve`: จาก `pending_approval`; ต้อง `record.approve`; `actor.approverTier ≥ requirement.minTier`; `actor.id ≠` ผู้ตรวจของรอบนี้; ห้ามอนุมัติซ้ำในรอบนี้; ครบ `requiredApprovals` → `approved` ไม่ครบอยู่ที่ `pending_approval`; maker เป็นผู้อนุมัติได้
- `post`: จาก `approved` (เส้นทาง B) ต้อง `record.post` → `posted`
- `sendBack`: จาก `pending_review` (สิทธิ์เหมือน `review`) หรือ `pending_approval` (สิทธิ์เหมือน `approve`) → `draft` รอบใหม่; ต้องมีเหตุผล
- `reject`: สถานะ/สิทธิ์เหมือน `sendBack` → `rejected` (สิ้นสุด); ต้องมีเหตุผล
- `cancel`: จาก `draft` โดย maker เท่านั้น → `cancelled`; ต้องมีเหตุผล
- สถานะสิ้นสุด (`posted`, `rejected`, `cancelled`) ทำอะไรต่อไม่ได้

- [ ] **Step 1: เทส `decide`** (pure, table-driven): ทุกการเปลี่ยนสถานะที่ถูกต้องของเส้นทาง A และ B; `reviewer cannot be the maker (SAME_AS_MAKER)`; `user holding maker+checker+approver cannot review own record`; `approver cannot approve what they reviewed in the same round (SAME_AS_REVIEWER)`; `maker may approve when a different user reviewed`; `same approver cannot approve twice (ALREADY_APPROVED)`; `two required approvals keep pending_approval after the first`; `tier below minTier gets TIER_TOO_LOW`; `tier above minTier may approve`; `sendBack, reject and cancel need a reason`; `terminal states reject every action (ILLEGAL_TRANSITION)`; `post only from approved on path B`; `actor without the permission gets NOT_PERMITTED`
- [ ] **Step 2:** รัน `npx vitest run tests/approval/decide.test.ts` Expected: FAIL
- [ ] **Step 3:** Implement `decide` เป็นฟังก์ชันบริสุทธิ์ใน `internal/decide.ts`
- [ ] **Step 4:** รัน เทส `decide` Expected: PASS
- [ ] **Step 5: migration** `prisma migrate dev --create-only --name approval` แล้วเติม SQL: trigger ห้าม UPDATE/DELETE/TRUNCATE บน `approval_steps`
- [ ] **Step 6: เทสด้วยฐานข้อมูล** `open then full path B flow reaches posted and writes one step per action`; `sendBack increments round and clears round approvals`; `statusOf returns null for unknown record`; `requirement snapshot survives replaceApprovalLimits after open` (เปิดรายการ → เปลี่ยนวงเงิน → `approve` ใช้ requirement เดิม); `act writes an audit row for every action`; `approval_steps raw UPDATE/DELETE/TRUNCATE fails`; `open twice for the same record fails`
- [ ] **Step 7:** รันเทสทั้งหมดของโมดูล Expected: FAIL แล้ว implement `store.ts` และ `approval.open/act/statusOf/listByStatus`
- [ ] **Step 8:** รัน `npx vitest run tests/approval` Expected: PASS
- [ ] **Step 9: Commit** `feat(approval): approval flow with segregation of duties`

---

### Task 10: seed ผังบัญชีตั้งต้น และตรวจรวม

**Files:**
- Create: `prisma/seed.ts` (ผังบัญชีตั้งต้นตามข้อ 6 ของ `docs/design/phase-1-design.md`)
- Modify: `package.json` (สคริปต์ `db:seed`)

**Interfaces:**
- Consumes: `ledger.createAccount`
- Produces: บัญชี key `CASH`, `BANK`, `CHEQUE_PENDING`, `AUCTION_RECEIVABLE`, `AUCTION_REVENUE`, `DONATION_REVENUE`, `BAD_DEBT_EXPENSE`, `OPENING_BALANCE_EQUITY` และหมวดค่าใช้จ่ายตัวอย่าง 10 หมวดจาก `DOC.MD` ข้อ 3.1 เป็น **ข้อมูลทดสอบ** รอนักบัญชียืนยัน ห้ามใช้จริง

- [ ] **Step 1:** เขียน `prisma/seed.ts` ที่ idempotent (ตรวจ key ก่อนสร้าง) ใส่คอมเมนต์หัวไฟล์ว่าเป็นข้อมูลทดสอบ รอนักบัญชียืนยัน
- [ ] **Step 2:** รันกับฐานข้อมูลเทสเท่านั้น (ผ่านเกต G1) ตรวจว่าอ่านกลับได้ครบ
- [ ] **Step 3: ตรวจรวม** (ตาม `verification-before-completion`): `npm run lint`, `npm run build`, `npm test` รายงานผลจริง; ตรวจ `git status` ว่าไม่มีไฟล์ `.env*` ถูก track
- [ ] **Step 4: Commit** `feat: seed test chart of accounts`

---

## ข้อที่ผู้ใช้ต้องยืนยันก่อนหรือระหว่างลงมือ

1. **เกต G1:** ผู้ใช้สั่งใช้ฐานท้องถิ่น `pungtaokong` แล้ว ยังต้องสร้าง `.env.test` เอง (รหัสผ่านไม่ส่งในแชท)
2. **ระดับผู้อนุมัติ (`minTier`)** เป็นแนวคิดที่ผมเพิ่ม เพื่อให้วงเงินต่างระดับและ "สิทธิ์สูงกว่าอนุมัติแทน" ทำงานได้ (`DOC.MD` มีหลายระดับผู้อนุมัติแต่มีบทบาทเดียว)
3. **คำนำหน้าเลขที่เอกสาร:** `AUC` และ `EXP` มาจาก `DOC.MD` ส่วน `SAL PAY DON TRF RCT WOF REV OPN` ผมตั้งเอง ลำดับ 4 หลักทุกชนิด (ตัวอย่าง `AUC-2026-001` ใน `DOC.MD` ใช้ 3 หลัก)
4. **ผู้ที่ Post (จ่าย) รายจ่ายได้:** ผมให้ `maker` และ `finance_admin` (`record.post`) `DOC.MD` ไม่ได้ระบุ
5. **เวอร์ชันแพ็กเกจ:** ผมตรวจจาก npm ตอนเขียนแผน (Next 16.4.6, Prisma 7.10.1, Better Auth 1.7.28, Vitest 5.1.2, TypeScript 7.0.2) ยังไม่ได้ติดตั้งหรือทดสอบความเข้ากัน Task 1 จะเป็นตัวตรวจ
