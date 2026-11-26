# Settings Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: ใช้ `/implement` (หนึ่งงานต่อหนึ่ง task) หรือ `/implement-spec` (หลาย task) ตาม `ai-workflow.mdc` และใช้ `tdd` ทุก task ขั้นตอนใช้ checkbox (`- [ ]`) ติดตามผล

**Goal:** ให้เจ้าหน้าที่ตั้งค่าที่ระบบการเงินต้องใช้ก่อนบันทึกรายการแรกได้จากหน้าจอ: ผังบัญชี (finance_admin), หมวดหมู่รายรับ/รายจ่าย และวงเงินอนุมัติ (system_admin)

**Architecture:** ใช้กฎที่อยู่ในโมดูล `settings` และ `ledger` ที่มีอยู่แล้ว (สิทธิ์ ตรวจข้อมูล audit) หน้าจอเป็นหน้าบางๆ ตามแบบหน้า `settings/users`: หน้า Server Component เรียก `requirePageActor` แล้วตรวจสิทธิ์เอง, server action เรียก `requireActor` เองทุกครั้ง, ผลลัพธ์ `{ ok: true } | { ok: false, message }` ภาษาไทย เพิ่มเมนู "ตั้งค่า" เป็นหน้ารวมลิงก์ตามสิทธิ์ของผู้ใช้

**Tech Stack:** Next.js 16 App Router, CSS Modules + tokens เดิม, Vitest + jsdom (ตามที่ใช้ใน `tests/ui`)

**Spec:** `design-system/pungtaokong/MASTER.md` (ฟอร์ม, ปุ่มยืนยัน, ช่องกรอกเงิน), `docs/design/phase-1-design.md` ข้อ 3, 7, 8 และ 9 ข้อ 2 (finance_admin จัดการผังบัญชี, system_admin จัดการหมวดหมู่และวงเงิน), `GLOSSARY.md` (หมวดหมู่, ผังบัญชี, วงเงินอนุมัติ)

## ขอบเขตและสิ่งที่ไม่ทำ

ทำ 3 หน้าตั้งค่า + หน้ารวม ไม่ทำ: แก้ชื่อ/รหัสบัญชีหรือชื่อหมวดที่สร้างแล้ว (โมดูลไม่มีการแก้ไข มีแต่สร้างและปิดใช้งาน), เปิดใช้งานกลับ, ดูประวัติเวอร์ชันวงเงินย้อนหลัง (รอหน้า audit log), บัญชีเงิน/วัตถุประสงค์/ยอดยกมา (แผน `treasury`), ปุ่มรันข้อมูล seed ผังบัญชีตั้งต้นจากหน้าจอ (seed รันด้วยคำสั่งตอนนักบัญชียืนยันแล้ว)

## Global Constraints

- ทุกข้อใน `MASTER.md` ที่ใช้ในแผนที่ 2: ปุ่ม/ช่องกรอก/แถวรายการสูงอย่างน้อย `56px`, องค์ประกอบกดได้อื่นอย่างน้อย `48 x 48px`, ช่องว่างระหว่างองค์ประกอบกดได้อย่างน้อย `12px`, ตัวอักษรไม่เล็กกว่า `18px`, ปุ่มใช้คำกริยามีไอคอนกำกับ, ห้ามบล็อก paste, รายการเป็นแถวไม่ใช่ตาราง, ไม่ล้นแนวนอนที่ `375px` แม้ใช้ตัวอักษร "ใหญ่มาก"
- ช่องเงิน: `inputmode="decimal"`, ผู้ใช้พิมพ์ `1,500.00` หรือ `1500` ได้ (ตัดคอมมาก่อนตรวจ), ตัวเลขเก็บเป็นสตริงและคำนวณด้วย `Decimal` ผ่าน `parseMoney`/`toDb`/`formatThb` ใน `src/lib/money.ts` ห้ามใช้ `number`/float; แสดงเงินแบบ `1,234.50 บาท` ชิดขวา `tabular-nums`
- การเปลี่ยนแปลงทุกชนิดลง audit (โมดูลทำให้อยู่แล้ว) รายการที่ปิดใช้งานต้องยังแสดงในหน้ารายการพร้อมป้าย "ปิดใช้งาน" ไม่หายไป ห้ามมีปุ่มลบ
- ปิดใช้งานบัญชี/หมวด และบันทึกวงเงินใหม่ ต้องกรอกเหตุผลใน `ConfirmDialog` ก่อน (โมดูลบังคับอยู่แล้ว หน้าจอต้องไม่ส่งถ้าเหตุผลว่าง)
- ข้อความ error ในหน้าจอเป็นไทยทั่วไป ไม่แสดงข้อความภาษาอังกฤษจากโมดูล ไม่ล็อกข้อความที่อาจมีข้อมูล ล็อกเฉพาะ `error.name`
- กฎโปรเจกต์เดิม: ไม่มี migration ในแผนนี้ ห้ามแตะ `.env*` ห้ามรันกับฐานข้อมูลนอกที่ผู้ใช้อนุญาต

## โมดูลกลางที่แผนนี้แตะ (ตาม `ai-workflow.mdc` ต้องระบุก่อนลงมือ)

- `ledger` (accounting): เพิ่ม **การอ่านอย่างเดียว** `listAccounts` ไม่แก้กฎลงบัญชีหรือ `createAccount`/`deactivateAccount` ที่มีอยู่
- `identity` (permissions): ไม่แก้ ใช้ `can(actor, "chart.manage" | "settings.manage")` ที่มีอยู่
- `audit`: เรียกผ่านโมดูลเดิม ไม่แก้
- `settings`: เพิ่มการอ่านวงเงินปัจจุบัน และเพิ่มการตรวจประเภทบัญชีเมื่อสร้างหมวด (Task 1)

## Review Focus

1. finance_admin เข้า `/app/settings/categories` หรือ `/app/settings/limits` ไม่ได้ และ system_admin เข้า `/app/settings/accounts` ไม่ได้ ทั้งที่หน้าและที่ server action เรียกตรง (Tasks 3–5)
2. ตั้งวงเงินที่ช่วงไม่ต่อเนื่อง/ไม่เริ่มที่ 0/ช่วงสุดท้ายมีขีดบน ต้องได้ข้อความไทยบอกช่วงไหนผิด และไม่บันทึกเวอร์ชันใหม่ ผู้ใช้ไม่ต้องพิมพ์ค่า "ตั้งแต่" ของช่วงถัดไปเอง (Task 5)
3. ช่องเงินรับ `1,000.50`, `1000`, ปฏิเสธ `-5`, `1.005`, `abc`, `1e3`, ค่าว่าง (Task 5)
4. กดสร้างซ้ำเร็วๆ หรือรหัส/ชื่อซ้ำ ต้องได้ข้อความไทยที่เข้าใจ ไม่ใช่หน้า error และไม่เกิดสองแถว (Tasks 3, 4)
5. หมวดรายรับผูกกับบัญชีประเภทค่าใช้จ่ายไม่ได้ (และกลับกัน) และผูกกับบัญชีที่ปิดใช้งานไม่ได้ ทั้งที่หน้าจอและที่โมดูล (Task 1, 4)

---

## โครงสร้างไฟล์

```
src/modules/ledger/internal/accounts.ts          (+ listAccounts, AccountSummary)
src/modules/ledger/index.ts                      (export เพิ่ม)
src/modules/settings/internal/categories.ts      (+ ตรวจประเภท/สถานะบัญชี)
src/modules/settings/internal/limits.ts          (+ currentApprovalLimits)
src/modules/settings/internal/errors.ts          (+ ACCOUNT_TYPE_MISMATCH, ACCOUNT_INACTIVE)
src/modules/settings/index.ts                    (export เพิ่ม)
src/ui/SelectField.tsx + .module.css             (ใหม่)
src/app/(app)/app/nav.ts                         (แก้: เมนู "ตั้งค่า")
src/app/(app)/app/NavLinks.tsx                   (แก้: ไอคอน settings)
src/app/(app)/app/(guarded)/settings/page.tsx    (ใหม่: หน้ารวม)
src/app/(app)/app/(guarded)/settings/accounts/   (ใหม่: page, AccountForm, actions, labels, css)
src/app/(app)/app/(guarded)/settings/categories/ (ใหม่)
src/app/(app)/app/(guarded)/settings/limits/     (ใหม่: page, LimitsEditor, limits-form.ts, actions, labels, css)
tests/settings/, tests/ledger/, tests/ui/        (เทสของแต่ละ task)
```

## Task 1: ส่วนอ่านและการตรวจในโมดูล

**Files:**
- Modify: `src/modules/ledger/internal/accounts.ts`, `src/modules/ledger/index.ts`
- Modify: `src/modules/settings/internal/{categories,limits,errors}.ts`, `src/modules/settings/index.ts`
- Test: `tests/ledger/accounts.test.ts` (เพิ่ม), `tests/settings/categories.test.ts`, `tests/settings/limits.test.ts` (เพิ่ม; ใช้ไฟล์ที่มีอยู่ ถ้าชื่อไฟล์ต่างให้ใช้ชื่อที่มีจริง)

**Interfaces:**
- Produces:
  - `type AccountSummary = { id: string; key: string; code: string; name: string; type: AccountType; active: boolean }`
  - `ledger.listAccounts(tx: Tx, f?: { type?: AccountType; activeOnly?: boolean }): Promise<AccountSummary[]>` เรียงตาม `code`
  - `settings.currentApprovalLimits(tx: Tx): Promise<{ versionId: string; version: number; createdAt: Date; reason: string; rows: LimitRow[] } | null>` (`rows` เรียงตาม `minAmount`, เงินเป็นสตริง 2 ตำแหน่ง, `null` เมื่อยังไม่เคยตั้ง)
  - รหัส error ใหม่ `ACCOUNT_TYPE_MISMATCH` (หมวด `income` ต้องใช้บัญชีประเภท `revenue`, หมวด `expense` ต้องใช้ `expense`) และ `ACCOUNT_INACTIVE` ใน `SettingsErrorCode`

- [ ] **Step 1: เขียนเทสล้มเหลว** — (a) `listAccounts` คืนเรียงตาม `code` และกรอง `type`/`activeOnly` ถูก (b) `createCategory` กับบัญชีผิดประเภทโยน `ACCOUNT_TYPE_MISMATCH` และกับบัญชีปิดใช้งานโยน `ACCOUNT_INACTIVE` โดยไม่สร้างแถว (c) หมวดที่มีอยู่เดิมในเทสเดิมยังผ่าน (ปรับเทสเดิมที่ใช้บัญชีผิดประเภทให้ถูกประเภท) (d) `currentApprovalLimits` คืน `null` เมื่อไม่มีเวอร์ชัน และคืนเวอร์ชันล่าสุดพร้อมแถวเรียงถูกหลัง `replaceApprovalLimits` สองครั้ง (e) เงินใน `rows` เป็นสตริง `"1000.00"` ไม่ใช่ `number`
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/ledger tests/settings` คาดว่า FAIL
- [ ] **Step 3: เขียนตาม Interfaces** ใน 3 ไฟล์ข้างบน (ตรวจประเภท/สถานะก่อนสร้างหมวด ต่อจากการค้นหาบัญชีเดิม)
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม และ `npx tsc --noEmit`
- [ ] **Step 5: Commit** — `feat(settings): อ่านวงเงินปัจจุบัน ตรวจประเภทบัญชีของหมวด และ listAccounts`

## Task 2: เมนู "ตั้งค่า" และหน้ารวม

**Files:**
- Modify: `src/app/(app)/app/nav.ts` (เมนู `{ href: "/app/settings", label: "ตั้งค่า", icon: "settings" }` แสดงเมื่อ `can` ได้อย่างน้อยหนึ่งใน `users.manage`, `settings.manage`, `chart.manage`; เอาเมนู "ผู้ใช้และสิทธิ์" เดิมออกจากแถบเมนู), `NavLinks.tsx` (ไอคอน Lucide `Settings`)
- Create: `src/app/(app)/app/(guarded)/settings/page.tsx` (หน้ารวม: การ์ดลิงก์ใหญ่ต่อหนึ่งหน้า แสดงเฉพาะที่ผู้ใช้มีสิทธิ์: ผู้ใช้และสิทธิ์ `users.manage`, หมวดหมู่ `settings.manage`, วงเงินอนุมัติ `settings.manage`, ผังบัญชี `chart.manage` แต่ละการ์ดมีชื่อ + คำอธิบายหนึ่งบรรทัด)
- Test: `tests/ui/nav.test.ts` (แก้), `tests/ui/settings-home.test.tsx` (ใหม่)

**Interfaces:**
- Produces: `NavIcon` เพิ่ม `"settings"`; ลิงก์ปลายทาง `/app/settings/users`, `/app/settings/categories`, `/app/settings/limits`, `/app/settings/accounts`

- [ ] **Step 1: เขียนเทสล้มเหลว** — `navItemsFor` ของ maker ไม่มี "ตั้งค่า"; ของ finance_admin มี "ตั้งค่า"; ของ system_admin มี "ตั้งค่า" และไม่มี "ผู้ใช้และสิทธิ์" ในแถบเมนู; หน้ารวมของ finance_admin มีลิงก์ผังบัญชีเท่านั้น ของ system_admin มีผู้ใช้/หมวดหมู่/วงเงิน ไม่มีผังบัญชี; ผู้ใช้ที่ไม่มีสิทธิ์ใดเลยเห็นข้อความ "ไม่มีสิทธิ์" (ใช้ `NoPermission` เดิมจาก `settings/users`)
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/ui/nav.test.ts tests/ui/settings-home.test.tsx`
- [ ] **Step 3: แก้ `nav.ts`/`NavLinks.tsx` และสร้างหน้ารวม** (หน้านี้เรียก `requirePageActor()` เองแบบหน้าอื่น)
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม
- [ ] **Step 5: Commit** — `feat(ui): เมนูตั้งค่าและหน้ารวมตามสิทธิ์`

## Task 3: ผังบัญชี (finance_admin)

**Files:**
- Create: `src/ui/SelectField.tsx` + `SelectField.module.css` (`<select>` ใช้ `<label>` เหนือช่อง สูง `56px` พร้อมข้อความช่วยเหลือและ error แบบเดียวกับ `TextField`; props `label`, `options: { value: string; label: string }[]`, `error?`, `helper?` และ props ปกติของ select)
- Create: `src/app/(app)/app/(guarded)/settings/accounts/{page.tsx,AccountForm.tsx,AccountRow.tsx,actions.ts,labels.ts,accounts.module.css}`
- Test: `tests/ui/select-field.test.tsx`, `tests/ui/accounts-actions.test.ts`, `tests/ui/accounts-page.test.tsx`

**Interfaces:**
- Consumes: `ledger.listAccounts`, `ledger.createAccount(tx, { key, code, name, type }, actorId)`, `ledger.deactivateAccount(tx, key, actorId, reason)`, `can`, `requireActor`
- Produces:
  - `createAccountAction(input: { code: string; name: string; type: AccountType }): Promise<{ ok: true } | { ok: false; message: string }>` สร้างบัญชีด้วย `key` = `ACC_<code>` (ดูข้อที่ต้องยืนยัน 1) ตรวจ `chart.manage` ก่อน ตัดช่องว่าง หัวท้าย; รหัสซ้ำ (Prisma unique) คืนข้อความไทย "รหัสบัญชีนี้ถูกใช้แล้ว"
  - `deactivateAccountAction(input: { key: string; reason: string }): Promise<{ ok: true } | { ok: false; message: string }>`
  - `accountErrorMessage(code: string): string` ใน `labels.ts`
- หน้ารายการ: แบ่งกลุ่มตามประเภท (สินทรัพย์, หนี้สิน, ทุน, รายได้, ค่าใช้จ่าย) แต่ละบัญชีเป็นแถว `รหัส ชื่อ` + ป้าย "ปิดใช้งาน" + ปุ่ม "ปิดใช้งาน" (เปิด `ConfirmDialog` ที่มีช่องเหตุผล) แบบฟอร์ม "เพิ่มบัญชี" (รหัส, ชื่อ, ประเภท)

- [ ] **Step 1: เขียนเทสล้มเหลว** — (a) action ของ maker/system_admin คืน `ok: false` โดยไม่เขียนฐานข้อมูล และไม่มี session ก็ล้ม (b) finance_admin สร้างสำเร็จ แถว audit `create` ถูกเขียน (c) รหัสซ้ำคืนข้อความไทย ไม่ throw (d) ปิดใช้งานเหตุผลว่างถูกปฏิเสธ (e) หน้าแสดงบัญชีที่ปิดใช้งานพร้อมป้ายและไม่มีปุ่มลบ (f) `SelectField` เชื่อม label/error กับ select ด้วย `aria-describedby`/`aria-invalid`
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/ui/select-field.test.tsx tests/ui/accounts-actions.test.ts tests/ui/accounts-page.test.tsx`
- [ ] **Step 3: เขียน `SelectField`, actions, labels, หน้าและฟอร์ม** ตามแบบ `settings/users` (หน้าเรียก `requirePageActor()` แล้วถ้าไม่มี `chart.manage` แสดง `NoPermission`; เมื่อผิดโฟกัสช่องแรกที่ผิดด้วย `focusFirstInvalidSoon`)
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม + `npm run lint`
- [ ] **Step 5: Commit** — `feat(ui): หน้าผังบัญชี`

## Task 4: หมวดหมู่ (system_admin)

**Files:**
- Create: `src/app/(app)/app/(guarded)/settings/categories/{page.tsx,CategoryForm.tsx,CategoryRow.tsx,actions.ts,labels.ts,categories.module.css}`
- Test: `tests/ui/categories-actions.test.ts`, `tests/ui/categories-page.test.tsx`

**Interfaces:**
- Consumes: `settings.createCategory(tx, by, { kind, name, parentId?, accountKey })`, `settings.deactivateCategory(tx, by, id, reason)`, `settings.listCategories(tx, { kind, activeOnly? })`, `ledger.listAccounts(tx, { type, activeOnly: true })`
- Produces:
  - `createCategoryAction(input: { kind: "income" | "expense"; name: string; parentId: string | null; accountKey: string }): Promise<{ ok: true } | { ok: false; message: string }>`
  - `deactivateCategoryAction(input: { id: string; reason: string }): Promise<{ ok: true } | { ok: false; message: string }>`
  - `categoryErrorMessage(code: string): string` ครอบ `FORBIDDEN`, `REASON_REQUIRED`, `DEPTH_EXCEEDED`, `KIND_MISMATCH`, `CATEGORY_NOT_FOUND`, `ACCOUNT_NOT_FOUND`, `ACCOUNT_TYPE_MISMATCH`, `ACCOUNT_INACTIVE`
- หน้ารายการ: สองส่วน "รายรับ" และ "รายจ่าย" หมวดหลักตามด้วยหมวดย่อยเยื้องเข้า แต่ละแถวแสดงชื่อ + บัญชีที่ผูก + ป้าย "ปิดใช้งาน" แบบฟอร์มเพิ่ม: ชนิด, ชื่อ, หมวดหลัก (ไม่บังคับ, เลือกได้เฉพาะหมวดหลักชนิดเดียวกัน), บัญชี (เลือกเฉพาะบัญชีที่ใช้งานอยู่และประเภทตรงกับชนิด: รายรับ → รายได้, รายจ่าย → ค่าใช้จ่าย)

- [ ] **Step 1: เขียนเทสล้มเหลว** — (a) action ของ finance_admin/maker ถูกปฏิเสธ (b) system_admin สร้างหมวดหลักและหมวดย่อยสำเร็จ (c) หมวดย่อยของหมวดย่อย คืน `DEPTH_EXCEEDED` เป็นข้อความไทย (d) บัญชีผิดประเภทคืน `ACCOUNT_TYPE_MISMATCH` เป็นข้อความไทยแม้เรียก action ตรง (e) ปิดใช้งานเหตุผลว่างถูกปฏิเสธ (f) ตัวเลือกบัญชีในฟอร์มกรองตามชนิดที่เลือก (g) หมวดที่ปิดใช้งานยังแสดงพร้อมป้าย
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/ui/categories-actions.test.ts tests/ui/categories-page.test.tsx`
- [ ] **Step 3: เขียน actions, labels, หน้าและฟอร์ม** (ไม่มีหมวดจากบัญชีให้เลือกเมื่อยังไม่มีบัญชีที่ตรงประเภท ให้แสดงข้อความและลิงก์ "ไปเพิ่มบัญชีที่ผังบัญชี" เมื่อผู้ใช้มีสิทธิ์ ไม่เช่นนั้นบอกให้ติดต่อผู้ดูแลการเงิน)
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม + `npm run lint`
- [ ] **Step 5: Commit** — `feat(ui): หน้าหมวดหมู่รายรับรายจ่าย`

## Task 5: วงเงินอนุมัติ (system_admin)

**Files:**
- Create: `src/app/(app)/app/(guarded)/settings/limits/{page.tsx,LimitsEditor.tsx,limits-form.ts,actions.ts,labels.ts,limits.module.css}`
- Test: `tests/ui/limits-form.test.ts`, `tests/ui/limits-actions.test.ts`, `tests/ui/limits-editor.test.tsx`

**Interfaces:**
- Consumes: `settings.currentApprovalLimits`, `settings.replaceApprovalLimits(tx, by, rows, reason)`, `parseMoney`, `toDb`, `formatThb`
- Produces:
  - `type LimitInput = { maxAmount: string; minTier: string; requiredApprovals: string }` (ช่องที่ผู้ใช้พิมพ์; ช่วงสุดท้ายไม่มี `maxAmount`)
  - `buildLimitRows(inputs: LimitInput[]): { ok: true; rows: LimitRow[] } | { ok: false; index: number; field: "maxAmount" | "minTier" | "requiredApprovals"; message: string }` แปลงเป็น `LimitRow[]` โดยคำนวณ `minAmount` ของช่วงแรก `"0.00"` และของช่วงถัดไป = `maxAmount` ก่อนหน้า + `0.01` ด้วย `Decimal`; ตัดคอมมา; ปฏิเสธค่าที่ `parseMoney` ปฏิเสธ, `maxAmount` ของช่วงที่ n ที่ไม่มากกว่าช่วงก่อนหน้า, `minTier` ไม่ใช่จำนวนเต็ม ≥ 0, `requiredApprovals` ไม่ใช่จำนวนเต็ม ≥ 1
  - `saveLimitsAction(input: { rows: LimitInput[]; reason: string }): Promise<{ ok: true } | { ok: false; message: string }>` เรียก `buildLimitRows` ซ้ำฝั่งเซิร์ฟเวอร์ (ไม่เชื่อ client) แล้ว `replaceApprovalLimits`
  - `limitsErrorMessage(code: string): string`
- หน้า: แสดงเวอร์ชันปัจจุบัน (หมายเลข วันที่ เหตุผล) แล้วตัวแก้ไข: ช่วงเป็นการ์ดเรียงลงมา "ช่วงที่ n: ตั้งแต่ {auto} ถึง [ช่องเงิน] บาท" (ช่วงสุดท้ายแสดง "ขึ้นไป ไม่จำกัด"), ต่อช่วงมีช่อง "ระดับผู้อนุมัติขั้นต่ำ" และ "จำนวนผู้อนุมัติที่ต้องมี", ปุ่ม "เพิ่มช่วง" (แยกช่วงสุดท้ายเป็นสองช่วง) และ "ลบช่วง" (ลบได้ทุกช่วงยกเว้นเหลือช่วงเดียว) กด "บันทึกวงเงินใหม่" เปิด `ConfirmDialog` สรุปทุกช่วงและบอกว่า "ใช้กับรายการที่สร้างหลังจากนี้เท่านั้น" พร้อมช่องเหตุผล เมื่อยังไม่มีเวอร์ชัน เริ่มจากหนึ่งช่วง `0.00` ขึ้นไป

- [ ] **Step 1: เขียนเทสล้มเหลว** — `limits-form`: (a) ผ่าน `[{ "50,000", 1, 1 }, { "", 2, 2 }]` ได้ `[0.00–50000.00 tier1 ×1, 50000.01–ไม่จำกัด tier2 ×2]` (b) `1.005`, `-5`, `abc`, `1e3`, ค่าว่างของช่วงที่ไม่ใช่ช่วงสุดท้าย ถูกปฏิเสธพร้อม `index`/`field` (c) ช่วงที่ 2 มี `maxAmount` ≤ ช่วงที่ 1 ถูกปฏิเสธ (d) `requiredApprovals` `0` และ `1.5` ถูกปฏิเสธ; `actions`: (e) ผู้ใช้ที่ไม่ใช่ system_admin ถูกปฏิเสธและไม่มีเวอร์ชันใหม่ (f) เหตุผลว่างถูกปฏิเสธ (g) สำเร็จสร้างเวอร์ชันใหม่ + audit `replace` (h) ส่งแถวที่ `buildLimitRows` ปฏิเสธตรงๆ ก็ถูกปฏิเสธที่เซิร์ฟเวอร์; `editor`: (i) เพิ่มช่วงแล้วค่า "ตั้งแต่" ของช่วงถัดไปเปลี่ยนเองถูกต้อง (j) error ของช่องโฟกัสที่ช่องนั้นและไม่ปิดกล่องยืนยัน
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/ui/limits-form.test.ts tests/ui/limits-actions.test.ts tests/ui/limits-editor.test.tsx`
- [ ] **Step 3: เขียน `buildLimitRows`, actions, labels, ตัวแก้ไขและหน้า**
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม + `npm run lint` + `npx tsc --noEmit`
- [ ] **Step 5: Commit** — `feat(ui): หน้าวงเงินอนุมัติ`

## Task 6: ตรวจรวม

**Files:** ไม่แก้โค้ด (ถ้าพบปัญหาให้กลับไปแก้ task ที่เป็นต้นเหตุก่อน ตาม `systematic-debugging`)

- [ ] **Step 1:** `npm run lint`, `npx tsc --noEmit`, `npm test` ผ่านทั้งหมด และ `npm run build` สำเร็จ (หยุด dev server ก่อน build)
- [ ] **Step 2: ตรวจในเบราว์เซอร์** ที่ `http://localhost:3000` (ผู้ใช้ทดสอบ `qa-admin` เป็น system_admin; ต้องการผู้ใช้ finance_admin ให้สร้างผ่านหน้าผู้ใช้ตามที่ทำไว้) ที่ `375/768/1024/1440px` และตัวอักษร "ใหญ่มาก": ผังบัญชี (เพิ่ม, รหัสซ้ำ, ปิดใช้งานต้องมีเหตุผล), หมวดหมู่ (เพิ่มหลัก/ย่อย, บัญชีผิดประเภทเลือกไม่ได้), วงเงิน (สามช่วง, ช่วงไม่ต่อเนื่อง, บันทึกแล้วเวอร์ชันเพิ่ม), สิทธิ์ข้ามบทบาทตาม Review Focus ข้อ 1 รายงานผ่าน/ไม่ผ่านจริงรายข้อ (สิ่งที่ผู้ใช้ต้องทดสอบด้วยเครื่องจริง เช่นการแตะ ให้บอกชัด)
- [ ] **Step 3: `code-review`** แล้วแก้ข้อที่เป็นปัญหาจริง จากนั้น `verification-before-completion` และ `finishing-a-development-branch` (หยุดรอผู้ใช้ก่อน merge/push)

## ข้อที่ต้องยืนยัน (มีค่าเริ่มต้นที่แนะนำ)

1. **`key` ของบัญชีที่สร้างจากหน้าจอ** = `ACC_<รหัส>` (แนะนำ): `key` เป็นรหัสคงที่ที่โค้ดอ้างถึง (เช่น `CASH`, `AUCTION_RECEIVABLE`) ผู้ใช้ไม่ควรตั้งเอง บัญชีที่สร้างจากหน้าจอเลือกใช้ผ่านหมวดหมู่ได้ แต่กฎลงบัญชีอัตโนมัติจะไม่รู้จัก ทางเลือก: ให้ผู้ใช้พิมพ์ `key` เองเมื่อเพิ่มบัญชี (เสี่ยงพิมพ์ผิด/ชนกับที่โค้ดใช้)
2. **เมนู**: แถบเมนูเปลี่ยนจาก "ผู้ใช้และสิทธิ์" เป็น "ตั้งค่า" (หน้ารวมที่มีทุกหน้าตั้งค่ารวมผู้ใช้) เพราะ `MASTER.md` จำกัดแถบล่างไม่เกิน 5 ช่อง และจะมีเมนูรายรับ/รายจ่าย/เงิน/รายงานตามมา ทางเลือก: คงเมนูผู้ใช้ไว้และเพิ่ม "ตั้งค่า" อีกช่อง
3. **ข้อมูลตั้งต้น**: ผังบัญชีตั้งต้นใน `prisma/seed-chart.ts` ยังรอนักบัญชียืนยัน แผนนี้ไม่รัน seed หน้าผังบัญชีจึงว่างจนกว่าจะเพิ่มเองหรือรัน seed ภายหลังตามที่ผู้ใช้สั่ง (ตรงกับกฎ "ห้ามรันกับฐานข้อมูลจนกว่าผู้ใช้สั่ง")
4. **แก้ไขชื่อ/รหัสไม่ได้**: ผิดพลาดต้องปิดใช้งานแล้วสร้างใหม่ (ตรงกับหลักห้ามแก้ทับ) ทางเลือก: เพิ่มโมดูลแก้ชื่อพร้อม audit ก่อนหน้า/หลัง (ขยายขอบเขต)

## ผลการลงมือจริง (2026-11-26)

- ทำครบ Task 1–5 และตรวจ Task 6 แล้ว: lint, tsc, `npm test` (40 ไฟล์ 427 เทส) และ `npm run build` ผ่าน
- ส่วนที่เพิ่มจากแผนและผู้ใช้รับทราบแล้ว: `DUPLICATE_NAME` ใน `settings.createCategory`, ตัวช่วยร่วม `settings/run-action.ts`, `SelectField` ใช้ `TextField.module.css` ร่วมกัน, หน้ารวมใช้ Banner ในหน้าแทน `NoPermission`
- ผลตรวจโค้ด (code-review): แก้โค้ดตายใน `accounts/labels.ts` และแก้บั๊กช่องเงินตอนออกจากช่องที่เคยเขียนทับ `1,5` เป็น `15.00` (ตอนนี้ใช้ตัวแปลงตัวเดียวกับตอนบันทึก)
- ความเสี่ยงที่ยอมรับ: ไม่มี unique constraint ชื่อหมวดในฐานข้อมูล (แผนห้ามมี migration) การกันชื่อซ้ำเป็นระดับแอป คำขอที่ซ้อนกันจากสองแท็บอาจสร้างซ้ำได้
- ยังไม่ได้ตรวจในเบราว์เซอร์: หน้าผังบัญชีด้วยบัญชี finance_admin จริง (ต้องใช้ 2FA), การทดสอบสัมผัสบนอุปกรณ์จริง
