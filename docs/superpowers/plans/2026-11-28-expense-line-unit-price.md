# จำนวนและราคาต่อหน่วยในบรรทัดบิลรายจ่าย Implementation Plan

> **For agentic workers:** ใช้ `/implement-spec` ทำตามแผนทีละงาน ขั้นตอนใช้ checkbox (`- [ ]`) ตามกฎ `.cursor/rules/ai-workflow.mdc` TDD ใช้ `tdd` ชุดเดียว

**Goal:** แต่ละบรรทัดในบิลรายจ่ายมี "จำนวน" และ "ราคาต่อหน่วย" ระบบคำนวณ "ยอดรวมบรรทัด" ให้ และเก็บทั้งสามค่าลงฐานข้อมูล

**Architecture:** เพิ่มคอลัมน์ `quantity` และ `unit_price` ให้ `expense_lines` ด้วย migration ใหม่ที่เขียนมือ `amount` ยังเป็นยอดบรรทัดที่ใช้รวมและลงบัญชีเหมือนเดิม โดย `amount = round(quantity × unit_price, 2)` ฟังก์ชันคำนวณเป็นของบริสุทธิ์ใน `src/lib/money.ts` ใช้ร่วมกันทั้งฝั่งฟอร์มและฝั่งเซิร์ฟเวอร์ ฝั่งเซิร์ฟเวอร์ตรวจซ้ำและห้ามรับยอดที่ไม่ตรงสูตร บิลหนึ่งบรรทัดแสดงเป็นแถวเดียวเมื่อคอลัมน์บิลกว้างพอ (container query) ไม่พอก็เป็นการ์ดสองชั้น

**Tech Stack:** Next.js 16 (CSS Modules), React 19, Prisma + PostgreSQL, decimal.js, Vitest + Testing Library

**Spec:** ข้อตกลงในแชทวันที่ 28 พ.ย. 2569: เก็บลงฐานข้อมูล, จำนวน × ราคาต่อหน่วย = ยอดเงิน (ระบบคำนวณ ไม่มีหน่วยนับ), จำนวนไม่บังคับ ค่าเริ่มต้น 1 ร่างเก่าเป็นจำนวน 1 ราคาเท่ายอดเดิม และ `design-system/pungtaokong/pages/expenses.md` กับ `MASTER.md`

**โมดูลกลางที่แตะ:** audit log (ข้อมูล before/after ของบรรทัดมีคีย์ใหม่ ไม่เปลี่ยนโค้ดของโมดูล audit) ไม่แตะ db, auth, permissions, approval flow, journal (ยอดรวมที่ส่งเข้าบัญชียังคำนวณจาก `amount`) **มี migration ใหม่** `20261128140000_expense_line_unit_price` ห้ามรันกับฐานข้อมูลจนกว่าผู้ใช้สั่ง เทสที่ต้องใช้ฐานข้อมูลรันเมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทสเท่านั้น

## Global Constraints

- เงินเป็น `Decimal` เท่านั้น ไม่ใช้ float จำนวนเป็น `numeric(12,3)` (มากกว่า 0 ทศนิยมไม่เกิน 3 ตำแหน่ง จำนวนเต็มไม่เกิน 9 หลัก) ราคาต่อหน่วยเป็น `numeric(18,2)` มากกว่า 0 ยอดบรรทัดเป็น `numeric(18,2)` เดิม สกุล THB
- สูตรเดียวทั้งระบบ: `amount = (quantity × unitPrice)` ปัดเป็น 2 ตำแหน่งแบบ `ROUND_HALF_UP` (ตรงกับ `round(numeric, 2)` ของ PostgreSQL สำหรับค่าบวก) ยอดบรรทัดที่ปัดแล้วต้องมากกว่า 0 และจำนวนเต็มไม่เกิน 16 หลัก
- ห้ามแก้ไฟล์ migration เดิม ห้าม `UPDATE` แถวใน `expense_lines` ใน migration เพราะ trigger `expense_lines_protect` ห้ามแก้บรรทัดของรายจ่ายที่จ่ายแล้ว แถวเก่าจึงมี `unit_price = NULL` และ `quantity = 1` (ค่าเริ่มต้นของคอลัมน์) ชั้นอ่านถือว่าราคาต่อหน่วยของแถวเก่าเท่ายอดบรรทัด
- ไม่เพิ่มหน่วยนับ ส่วนลด หรือช่องแก้ยอดบรรทัดเอง ยอดบรรทัดแสดงเป็นข้อความที่คำนวณให้ ไม่ใช่ช่องกรอก
- ข้อความที่ปักไว้: ป้ายช่อง "จำนวน" และ "ราคาต่อหน่วย (บาท)" หัวคอลัมน์ "หมวด / รายละเอียด / จำนวน / ราคาต่อหน่วย / ยอดรวม" ข้อผิดพลาด "กรุณากรอกจำนวน", "จำนวนไม่ถูกต้อง กรอกเป็นตัวเลขมากกว่า 0 ทศนิยมไม่เกิน 3 ตำแหน่ง เช่น 2.5", "กรุณากรอกราคาต่อหน่วย", "ราคาต่อหน่วยไม่ถูกต้อง กรอกเป็นตัวเลข เช่น 1,500.00", "ราคาต่อหน่วยต้องมากกว่า 0", "ยอดรวมของบรรทัดนี้ต้องมากกว่า 0.00 บาท ลองเพิ่มจำนวนหรือราคา", "ยอดรวมของบรรทัดนี้สูงเกินกว่าที่ระบบรับได้"
- ตัวอักษรไม่ต่ำกว่า 16px ใช้ `--fs-*` ตัวเลขใช้ `tabular-nums` ชิดขวา ทุกปุ่มมีไอคอนกับคำ ป้ายของช่องกรอกอยู่ใน accessibility tree เสมอ ชื่อช่องของโปรแกรมอ่านจอไม่ซ้ำกับหัวคอลัมน์ที่ `aria-hidden`
- แก้เฉพาะไฟล์ที่ระบุ ไม่ refactor ข้างเคียง ห้ามสร้าง commit จนกว่าผู้ใช้สั่ง ห้ามอ่านค่าใน `.env*`

## Review Focus

- ปัดเศษ: `1.005 × 1.00 = 1.005` ต้องได้ `1.01` และ `0.5 × 0.03 = 0.015` ต้องได้ `0.02` ทั้งฟอร์มและเซิร์ฟเวอร์ (เทสงาน 1, 3 และ 5)
- จำนวนเล็กจนยอดปัดเป็น `0.00` (`0.001 × 0.01`): ปฏิเสธด้วยข้อความ "ต้องมากกว่า 0.00" ไม่บันทึกบรรทัดยอดศูนย์ (เทสงาน 1, 3 และ 5)
- ช่องจำนวนว่าง: ไม่เดาเป็น 1 เงียบ ๆ ให้ขึ้น "กรุณากรอกจำนวน" (ค่าเริ่มต้น 1 มีให้ตอนเพิ่มบรรทัดเท่านั้น) (เทสงาน 5)
- ร่างเก่าที่ `unit_price` เป็น NULL: เปิดแก้ได้ เห็นจำนวน 1 ราคา = ยอดเดิม และบันทึกซ้ำได้ (เทสงาน 3 และ 5)
- ลูกค้าส่งยอดที่ไม่ตรงสูตร หรือส่งจำนวนโดยไม่ส่งราคา: เซิร์ฟเวอร์ปฏิเสธ `AMOUNT_INVALID` ไม่บันทึก (เทสงาน 3)
- คอลัมน์บิลแคบ (มือถือ และจอ 1024–1279px): ไม่ล้นแนวนอน ตัวเลขไม่ถูกตัด (ตรวจบนจอที่ 375, 1024, 1440 ในงาน 7)

---

### Task 1: ฟังก์ชันคำนวณยอดบรรทัด

**Files:**
- Modify: `src/lib/money.ts` (เพิ่มท้ายไฟล์ ไม่แตะฟังก์ชันเดิม)
- Modify: `src/ui/money-input.ts` (เพิ่ม `parseQuantityInput`)
- Test: `tests/lib/money.test.ts`

**Interfaces:**
- Produces:

```ts
export function parseQuantity(input: string): Decimal; // /^\d{1,9}(\.\d{1,3})?$/ และ > 0 ไม่ผ่านโยน MoneyError
export function lineAmount(quantity: Decimal, unitPrice: Decimal): Decimal; // ปัด 2 ตำแหน่ง ROUND_HALF_UP; จำนวนเต็มเกิน 16 หลักโยน MoneyError; ไม่ตรวจว่า > 0 (ผู้เรียกตรวจ)
export function formatQuantity(quantity: Decimal): string; // "2.5", "1", "0.125" (ตัด 0 ท้าย ไม่มีคอมมา)
// src/ui/money-input.ts
export function parseQuantityInput(input: string): Decimal | null; // trim แล้วเรียก parseQuantity ผิดรูปแบบ = null
```

- [ ] **Step 1: เขียนเทสที่ล้มเหลว** ใน `tests/lib/money.test.ts`: (ก) `lineAmount(new Decimal("1.005"), new Decimal("1.00")).toFixed(2) === "1.01"`, `lineAmount(0.5, 0.03).toFixed(2) === "0.02"` และ `lineAmount(2.5, 120.00).toFixed(2) === "300.00"` (ข) `parseQuantity("2.5")` ผ่าน, `"0"`, `"-1"`, `"1.0001"`, `"1,5"`, `""`, `"1234567890"` โยน `MoneyError` (ค) `lineAmount` กับค่า `new Decimal("999999999")` × `new Decimal("99999999999999.99")` โยน `MoneyError` (ง) `formatQuantity(new Decimal("2.500")) === "2.5"`, `formatQuantity(new Decimal("1.000")) === "1"` (จ) `parseQuantityInput("  2.5 ")` ได้ `2.5` และ `parseQuantityInput("abc")` ได้ `null`
- [ ] **Step 2: รัน** `npx vitest run tests/lib/money.test.ts` คาดว่าล้มเหลวเพราะยังไม่มีฟังก์ชัน
- [ ] **Step 3: เขียนฟังก์ชัน** ตามสัญญา ใช้ `toDecimalPlaces(2, Decimal.ROUND_HALF_UP)`
- [ ] **Step 4: รันเทสเดิม** คาดว่าผ่าน

### Task 2: คอลัมน์ใหม่และ migration

**Files:**
- Create: `prisma/migrations/20261128140000_expense_line_unit_price/migration.sql`
- Modify: `prisma/schema.prisma` (model `ExpenseLine`)
- Test: `tests/expenses/draft.test.ts` (ข้อ constraint ของงาน 3)

**Interfaces:**
- Produces: `ExpenseLine.quantity: Decimal` (`@default(1) @db.Decimal(12, 3)`) และ `ExpenseLine.unitPrice: Decimal | null` (`@map("unit_price") @db.Decimal(18, 2)`)

- [ ] **Step 1: เพิ่มสองฟิลด์ใน `schema.prisma`** ตามสัญญา ห้ามรัน `prisma migrate dev` เพราะต้องต่อฐานข้อมูล
- [ ] **Step 2: เขียน `migration.sql` ด้วยมือ** `ALTER TABLE "expense_lines" ADD COLUMN "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1, ADD COLUMN "unit_price" DECIMAL(18,2);` แล้ว `ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_unit_check" CHECK ("quantity" > 0 AND ("unit_price" IS NULL OR ("unit_price" > 0 AND "amount" = round("quantity" * "unit_price", 2))));` ไม่มี `UPDATE` ไม่แตะ trigger เดิม
- [ ] **Step 3:** `npx prisma validate` และ `npx prisma generate` (ไม่ต่อฐานข้อมูล) คาดว่าผ่าน ไม่ `migrate deploy` ไม่ `migrate dev`

### Task 3: โมดูล expenses เขียนและอ่านจำนวนกับราคา

**Files:**
- Modify: `src/modules/expenses/internal/types.ts` (`ExpenseLineInput`, `ExpenseDetail.lines`)
- Modify: `src/modules/expenses/internal/draft.ts` (`validLines`, ค่าก่อน/หลังของ audit ใน `applyPatch`)
- Modify: `src/modules/expenses/internal/read.ts` (การแมปบรรทัดใน `get`)
- Test: `tests/expenses/draft.test.ts` (ต้องใช้ฐานข้อมูลเทส รันเมื่อผู้ใช้สั่งเท่านั้น)

**Interfaces:**
- Consumes: `parseQuantity`, `lineAmount`, `formatQuantity` (งาน 1) และคอลัมน์ใหม่ (งาน 2)
- Produces:

```ts
export type ExpenseLineInput = { categoryId: string; description: string; amount: string; quantity?: string; unitPrice?: string };
// ExpenseDetail.lines[n] เพิ่ม: quantity: string (formatQuantity); unitPrice: string (toFixed(2); แถวเก่าที่ NULL ใช้ยอดบรรทัด)
```

กติกา `validLines`: ไม่ส่ง `quantity` และ `unitPrice` เลย = พฤติกรรมเดิม บันทึก `quantity = 1`, `unitPrice = amount` ส่งครบทั้งคู่ = `amount` ที่ส่งมาต้องเท่ากับ `lineAmount(quantity, unitPrice)` ไม่เท่ากัน โยน `ExpenseError("AMOUNT_INVALID")` ส่งแค่อย่างใดอย่างหนึ่ง หรือพาร์สไม่ผ่าน หรือยอดคำนวณ ≤ 0 หรือ `MoneyError` จาก `lineAmount` โยน `AMOUNT_INVALID` เช่นกัน ค่า `before.lines` / `after.lines` ใน audit มีคีย์ `categoryId, description, quantity, unitPrice, amount` (สตริง) ตัวเก็บยอดรวม `totalOf` ไม่เปลี่ยน

- [ ] **Step 1: เขียนเทสที่ล้มเหลว** (ก) บันทึกบรรทัด `{ quantity: "2.5", unitPrice: "120.00", amount: "300.00" }` แล้ว `get` คืน `quantity "2.5"`, `unitPrice "120.00"`, `amount "300.00"` และ `total` เท่ากับ `300.00` (ข) บรรทัดที่ไม่ส่ง `quantity`/`unitPrice` (แบบที่เทสเดิมใช้) คืน `quantity "1"` และ `unitPrice` เท่า `amount` (ค) `{ quantity: "2", unitPrice: "10.00", amount: "25.00" }` โยน `AMOUNT_INVALID` และส่งเฉพาะ `quantity` ก็โยน `AMOUNT_INVALID` (ง) `{ quantity: "0.001", unitPrice: "0.01", amount: "0.00" }` โยน `AMOUNT_INVALID` (จ) ปัด: `{ quantity: "3", unitPrice: "0.33", amount: "0.99" }` ผ่านและ `{ quantity: "0.5", unitPrice: "0.03", amount: "0.02" }` ผ่าน (0.015 ปัดเป็น 0.02) (ฉ) แถวเก่าที่ INSERT ตรง ๆ ด้วย SQL โดยไม่ใส่สองคอลัมน์ `get` คืน `quantity "1"` `unitPrice` เท่า `amount` (ช) INSERT ตรง ๆ ด้วย `quantity = 2, unit_price = 10.00, amount = 25.00` ถูก constraint `expense_lines_unit_check` ปฏิเสธ (ซ) audit ของ `saveDraft` มี `quantity` และ `unitPrice` ใน `after.lines`
- [ ] **Step 2: รัน** `npx vitest run tests/expenses/draft.test.ts` (เมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทสและ migration ถูกรันกับฐานข้อมูลเทสแล้ว) คาดว่าล้มเหลวที่ข้อใหม่
- [ ] **Step 3: แก้ `types.ts`, `validLines`, `applyPatch`, `get`** ตามสัญญา `createMany` ใส่ `quantity` และ `unitPrice` เสมอ ไม่ปล่อยให้เป็น NULL สำหรับบรรทัดที่เขียนใหม่
- [ ] **Step 4: รันเทสของโมดูลที่มีอยู่** `npx vitest run tests/expenses` คาดว่าผ่านทั้งหมด (เทสเดิมที่ส่งแค่ `amount` ต้องไม่พัง) ถ้าผู้ใช้ยังไม่สั่งใช้ฐานข้อมูล ให้บอกตรง ๆ ว่ายังไม่ได้รันงานนี้

### Task 4: แอ็กชัน หน้าแก้ร่าง และหน้ารายละเอียด

**Files:**
- Modify: `src/app/(app)/app/(guarded)/expenses/actions.ts` (zod ของ `lines`)
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/edit/page.tsx` (ส่ง `quantity`/`unitPrice` เข้า `draft.lines`)
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/page.tsx` (รายการ)
- Test: `tests/ui/expenses-actions.test.ts`, `tests/ui/expense-detail.test.tsx`

**Interfaces:**
- Consumes: `ExpenseLineInput`, `ExpenseDetail.lines` ที่มี `quantity`/`unitPrice` (งาน 3)
- zod: `{ categoryId, description: text(500), amount: text(40), quantity: text(40).optional(), unitPrice: text(40).optional() }`
- `WizardDraft.lines[n]` (ประกาศในงาน 5) รับ `quantity: string; unitPrice: string` จาก `detail.lines`
- หน้ารายละเอียด: บรรทัดที่ `quantity !== "1"` แสดงบรรทัดรองใต้ชื่อว่า `{quantity} × {money(unitPrice)} บาท` บรรทัดที่จำนวน 1 แสดงเหมือนเดิม ยอดบรรทัดยังชิดขวา

- [ ] **Step 1: เขียนเทสที่ล้มเหลว** ใน `expenses-actions.test.ts` `saveExpenseDraftAction` ส่ง `quantity`/`unitPrice` ผ่านไปถึง `expenses.saveDraft` ครบ (ใช้ spy หรือตรวจจากผลอ่านตามรูปแบบเทสเดิมของไฟล์) และข้อความที่เกินความยาว 40 ถูกปฏิเสธ ใน `expense-detail.test.tsx` บรรทัดจำนวน `2.5` ราคา `120.00` เห็น "2.5 × 120.00 บาท" และบรรทัดจำนวน 1 ไม่เห็นข้อความ "×"
- [ ] **Step 2: รัน** `npx vitest run tests/ui/expenses-actions.test.ts tests/ui/expense-detail.test.tsx` คาดว่าล้มเหลวที่ข้อใหม่ (ไฟล์ `expenses-actions` มีส่วนที่ใช้ฐานข้อมูล รันเฉพาะส่วนที่ไม่ใช้ หรือรอผู้ใช้สั่ง)
- [ ] **Step 3: แก้สามไฟล์** ตามสัญญา
- [ ] **Step 4: รันเทสเดิม** คาดว่าผ่าน

### Task 5: ฟอร์มบิล จำนวน ราคา ยอดรวมบรรทัด

**Files:**
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/edit/wizard-types.ts` (`Line`, `Errors.lineErrors`)
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/edit/ExpenseWizard.tsx` (`WizardDraft`, `lineProblems`, `errorItems`, `partialPatch`, `fullPatch`, state เริ่มต้น, `addCategory`, `pendingFocus`)
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/edit/steps/LinesStep.tsx` (`linesTotal`, ช่องกรอก, หัวคอลัมน์, ยอดรวมบรรทัด)
- Test: `tests/ui/expense-wizard.test.tsx`

**Interfaces:**
- Consumes: `parseQuantityInput`, `parseMoneyInput`, `lineAmount`, `formatThb`, `formatQuantity`
- `Line = { key; categoryId; description; quantity: string; unitPrice: string }` (ตัด `amount` ออกจากสถานะฟอร์ม ยอดบรรทัดคำนวณจาก `quantity` และ `unitPrice` เสมอ)
- `lineErrors[key]: { categoryId?; quantity?; unitPrice? }`
- ช่องใหม่ id: `line-qty-${key}` และ `line-price-${key}` (แทน `line-amt-${key}`) `errorItems` ลิงก์ไปสองรหัสนี้ `pendingFocus` โฟกัสที่ `line-price-${key}`
- `addCategory` สร้างบรรทัดใหม่ `{ quantity: "1", unitPrice: "" }` ร่างที่เปิดมาแปลง `quantity` ด้วย `formatQuantity(new Decimal(...))` และ `unitPrice` ด้วย `formatMoneyInput`
- `partialPatch` / `fullPatch` ส่ง `{ categoryId, description, quantity, unitPrice, amount }` โดย `quantity` เป็นสตริงที่ `formatQuantity` ได้ `unitPrice` และ `amount` เป็น `toDb(...)` และ `amount = toDb(lineAmount(q, p))`
- `linesTotal(lines)` รวมยอดบรรทัดที่คำนวณได้และมากกว่า 0 (บรรทัดที่ยังไม่ครบนับเป็น 0)
- `LinesStep`: ป้ายช่อง "จำนวน" (`inputMode="decimal"`) และ "ราคาต่อหน่วย (บาท)" (`MoneyField`) ยอดรวมบรรทัดเป็น `<output>` ที่ชื่อ "ยอดรวมของบรรทัดที่ N" แสดง `1,250.00 บาท` หรือ `–` ถ้ายังคำนวณไม่ได้ ตัวเลขชิดขวา `tabular-nums` กด Enter ในช่องใดไม่เพิ่มบรรทัด

- [ ] **Step 1: ปรับและเพิ่มเทส** (ก) ฟังก์ชัน `lines()` ในเทสเดิมที่พิมพ์ "ยอดเงิน (บาท)" เปลี่ยนเป็นพิมพ์ "ราคาต่อหน่วย (บาท)" ข้อ "adds a line" เดิม: กด "ค่าวัสดุ" สองครั้งเห็นช่อง "จำนวน" ค่า `1` สองช่อง พิมพ์ราคา `1000` กับ `250.50` เห็น "รวม 1,250.50 บาท" ลบบรรทัดที่ 2 เหลือ `1,000.00` (ข) จำนวน `2.5` ราคา `120` เห็นยอดรวมบรรทัด "300.00 บาท" และ "รวม 300.00 บาท" (ค) ปัด: จำนวน `0.5` ราคา `0.03` ยอดบรรทัด `0.02` (ง) ล้างช่องจำนวนแล้วส่ง เห็น "กรุณากรอกจำนวน" ไม่เรียก `saveExpenseDraftAction` (จ) จำนวน `0.001` ราคา `0.01` ส่งแล้วเห็น "ยอดรวมของบรรทัดนี้ต้องมากกว่า 0.00 บาท ลองเพิ่มจำนวนหรือราคา" (ฉ) ราคาว่าง/ผิดรูปแบบ/0 ได้ข้อความตามที่ปักไว้ (แทนข้อความ "ยอดเงิน" เดิมในเทสเดิม) (ช) ส่งสำเร็จ: `submitExpenseAction` ถูกเรียกหลัง `saveExpenseDraftAction` ที่ patch มี `lines: [{ categoryId, description, quantity: "2.5", unitPrice: "120.00", amount: "300.00" }]` (ซ) ร่างเก่าที่ส่ง `quantity: "1"`, `unitPrice` เท่ายอดเดิม เห็นจำนวน `1` และราคาที่จัดรูปแบบแล้ว และร่างที่ `categoryId` เป็น `"missing"` ยังเห็น "ไม่พบหมวด" กับยอดบรรทัด
- [ ] **Step 2: รัน** `npx vitest run tests/ui/expense-wizard.test.tsx tests/ui/category-board.test.tsx` คาดว่าล้มเหลวที่การกรอกและข้อความใหม่ (ถ้า global setup ของ vitest ต่อฐานข้อมูล ให้ใช้ config ชั่วคราวที่ไม่มี `globalSetup` แล้วลบทิ้งหลังรัน ไม่รัน `migrate deploy`)
- [ ] **Step 3: แก้สามไฟล์** ตามสัญญา อย่าเปลี่ยน `ExpenseDraftInput` ฝั่งเซิร์ฟเวอร์เพิ่มจากงาน 3 อย่าเพิ่มช่องส่วนลดหรือหน่วยนับ
- [ ] **Step 4: รันเทสเดิม** คาดว่าผ่าน

### Task 6: ชื่อช่องและข้อความที่เกี่ยวกับยอดเงินเดิม

**Files:**
- Modify: `src/app/(app)/app/(guarded)/field-labels.ts` เฉพาะถ้ามีข้อความของบรรทัดที่อ้างถึง "ยอดเงิน" ของบรรทัดโดยตรง (ตรวจแล้วค่อยแก้ ถ้าไม่มี ข้ามงานนี้และบอกในสรุป)
- Modify: `design-system/pungtaokong/pages/expenses.md` เฉพาะหัวข้อ "บันทึกรายจ่ายหน้าเดียว"

- [ ] **Step 1:** ค้น `ยอดเงิน (บาท)` ใน `src` และ `tests` ที่เกี่ยวกับบรรทัดรายจ่าย แก้ให้ตรงชื่อใหม่ ไม่แตะฟอร์มอื่น (ประมูล ยอดยกมา บริจาค)
- [ ] **Step 2: แก้ `pages/expenses.md`** บรรทัดที่ว่า "ไม่มีจำนวนชิ้นและส่วนลด" เป็น "บรรทัดมีจำนวน (ค่าเริ่มต้น 1) และราคาต่อหน่วย ระบบคำนวณยอดรวมบรรทัด ไม่มีส่วนลดและหน่วยนับ" และบรรทัด "บรรทัดในบิล" ให้ตรงกับช่องใหม่ พร้อมกติกา "หนึ่งบรรทัดต่อหนึ่งแถวเมื่อคอลัมน์บิลกว้างพอ ไม่พอเป็นการ์ดสองชั้น" และ "ขวากว้าง 26rem" เป็นความกว้างใหม่ของงาน 7 ข้ออื่นของไฟล์ไม่แก้

### Task 7: โครงบรรทัดเดียวและความกว้างคอลัมน์บิล

**Files:**
- Modify: `src/app/(app)/app/(guarded)/expenses/expenses.module.css` (กฎ `.lineList`, `.lineHead`, `.lineBox` และ `.counter` ที่ 1024px ขึ้นไป)
- Modify: `src/app/(app)/app/(guarded)/expenses/[id]/edit/steps/LinesStep.tsx` (ชื่อคลาสของช่องใหม่ตามงาน 5 ถ้าจำเป็น)

**Interfaces:**
- `.lineList` เป็น `container-type: inline-size` แถวแสดงตาม container ไม่ตามความกว้างจอ
- container กว้างตั้งแต่ `44rem`: หนึ่งแถว คอลัมน์ `minmax(6rem, 0.9fr) minmax(8rem, 1.1fr) 4.5rem 6.5rem 7.5rem 5rem` (หมวด, รายละเอียด, จำนวน, ราคาต่อหน่วย, ยอดรวมบรรทัด, ลบ) หัวคอลัมน์ `.lineHead` ใช้คอลัมน์เดียวกัน `aria-hidden` ป้ายของช่องกรอกถูกซ่อนเฉพาะตา ตัวเลขชิดขวา
- container แคบกว่า `44rem`: การ์ดสองชั้น ชั้นแรกชื่อหมวดกับปุ่มลบ ชั้นสองเป็นกริด 2×2 (จำนวน, ราคาต่อหน่วย, ยอดรวมบรรทัด, รายละเอียดเต็มแถว) ป้ายของช่องมองเห็น ไม่มีแถบเลื่อนแนวนอน
- `.counter` ตั้งแต่ 1024px: `grid-template-columns: minmax(0, 1fr) clamp(32rem, 40vw, 42rem)` สำหรับ 1024–1279px (ที่ความกว้างนี้บิลเป็นการ์ดสองชั้น) และตั้งแต่ 1280px `clamp(47rem, 46vw, 54rem)` (บิลเป็นแถวเดียว) ไม่แตะโครงสามคอลัมน์อื่นของหน้า

- [ ] **Step 1: แก้ CSS** ตามสัญญา ใช้เฉพาะโทเค็นสีเดิม
- [ ] **Step 2: ตรวจบนจอ** ต้องล็อกอินก่อน เปิด `/app/expenses/new` เพิ่มสามบรรทัด ดูที่ 375, 768, 1024, 1280, 1440 ว่าไม่ล้นแนวนอน ตัวเลขไม่ถูกตัด ปุ่มลบมีคำ ถ้าล็อกอินไม่ได้ให้บอกตรง ๆ ว่ายังไม่ได้ดูบนจอ

### Task 8: ตรวจก่อนบอกว่าเสร็จ

**Files:** ไม่เพิ่มฟีเจอร์ ถ้าเทสหรือหน้าตาไม่ตรงให้กลับไปแก้งานที่เป็นเจ้าของ

- [ ] **Step 1:** `npm run lint` ต้องไม่มี error ในไฟล์ที่แก้
- [ ] **Step 2:** `npx vitest run tests/lib/money.test.ts tests/ui/expense-wizard.test.tsx tests/ui/category-board.test.tsx` ต้องผ่าน (ใช้ config ชั่วคราวถ้า global setup ต่อฐานข้อมูล)
- [ ] **Step 3:** เทสที่ใช้ฐานข้อมูล (`tests/expenses`, `tests/ui/expenses-actions.test.ts`, `tests/ui/expense-detail.test.tsx` ส่วนที่ใช้ฐานข้อมูล) รันเมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทสและ migration ใหม่ถูก deploy กับฐานข้อมูลเทสแล้ว ถ้ายังไม่ได้รัน ให้เขียนในสรุปว่า "ยังไม่ได้รัน" ห้ามอ้างว่าผ่าน
- [ ] **Step 4:** `npm run build` ผ่าน
- [ ] **Step 5:** ใช้ `verification-before-completion` แล้วหยุด ไม่ commit และไม่ push จนกว่าผู้ใช้สั่ง
