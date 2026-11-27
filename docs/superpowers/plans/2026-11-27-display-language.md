# รองรับไทย อังกฤษ และจีนตัวเต็ม Implementation Plan

> **For agentic workers:** ใช้ `/implement` ทำตามแผนทีละงาน ขั้นตอนใช้ checkbox (`- [ ]`) ตามกฎ `.cursor/rules/ai-workflow.mdc` ไม่ใช้ subagent-driven-development

**Goal:** ผู้ใช้เลือกภาษาไทย อังกฤษ หรือจีนตัวเต็มได้ทั้งก่อนและหลังล็อกอิน และคำที่ระบบเขียนเองเปลี่ยนตามภาษานั้น

**Architecture:** พจนานุกรมสามภาษาอยู่ใน `src/i18n` เป็นฟังก์ชันล้วน `translate` / `formatDate` / `formatDateTime` / `moneyUnit` ภาษาไทยครบทุกคีย์ ถ้าอังกฤษหรือจีนไม่มีคำนั้นให้คืนภาษาไทย ภาษาของบัญชีอยู่คอลัมน์ `language` ใน `user_preferences` คู่กับขนาดตัวอักษร และลง audit `set_language` หน้าก่อนล็อกอินใช้คุกกี้ `pungtaokong-language` พอล็อกอินสำเร็จตั้งคุกกี้ให้ตรงกับบัญชี ที่อยู่หน้าไม่เปลี่ยนตามภาษา

**Tech Stack:** Next.js 16 (App Router, CSS Modules), React 19, Prisma/PostgreSQL, Vitest

**Spec:** ข้อตกลงในแชทวันที่ 2026-11-27 (Q1–Q8) ที่บันทึกใน `design-system/pungtaokong/MASTER.md` (Typography, Layout and Navigation) และ `GLOSSARY.md` (ชื่อวัตถุประสงค์ บัญชีเงิน หมวดหมู่ เป็นข้อความเดียวตามที่บันทึก)

**โมดูลกลางที่แตะ:** identity (`getLanguage` / `setLanguage` ใน preferences) และ audit ผ่าน `record` แบบเดียวกับ `set_text_size` ไม่แตะ auth, permissions, approval, journal

## Global Constraints

- ภาษาที่อนุญาตมีแค่ `th`, `en`, `zh-Hant` ค่าเริ่มต้น `th` ชื่อในตัวเลือกคงเป็น ไทย / English / 繁體中文 ทุกภาษา
- แปลเฉพาะคำของระบบ ข้อความที่ผู้ใช้พิมพ์ (ผู้รับเงิน วัตถุประสงค์ หมวดหมู่ ชื่อบัญชีเงิน เหตุผล ชื่อผู้ใช้) และชื่อมูลนิธิ "พึ่งเต่ากง" ไม่แปล
- วันที่ไทยเป็นปี พ.ศ. เช่น `27 พ.ย. 2569` อังกฤษ `27 Nov 2026` จีน `2026年11月27日` ตามปฏิทิน Asia/Bangkok เวลา 24 ชั่วโมงเวลาไทยทุกภาษา
- ตัวเลขเงินไม่เปลี่ยน หน่วยเป็น `บาท` / `baht` / `泰銖`
- คำที่ยังไม่มีคำแปลแสดงภาษาไทย ไม่แสดงคีย์หรือช่องว่าง
- ผู้ใช้เปลี่ยนได้เฉพาะภาษาของตัวเอง และทุกรายการลง audit
- ปุ่มเลือกภาษาเป็นแถบเดียว `aria-pressed` ชื่อไม่ถูกตัด สูงตาม `--control-height`
- ฟอนต์ไทยและอังกฤษใช้ Noto Sans Thai จีนใช้ Noto Sans TC และ `lang` เป็น `th` / `en` / `zh-Hant`
- ห้ามแก้ไฟล์ migration เดิม ให้เพิ่มไฟล์ใหม่ ห้ามรัน migration กับฐานข้อมูลจนกว่าผู้ใช้สั่ง ห้าม commit จนกว่าผู้ใช้สั่ง
- เทสที่ใช้ฐานข้อมูลรันได้เมื่อผู้ใช้สั่งใช้ฐานข้อมูลเทสเท่านั้น

## Review Focus

- เวลา UTC ที่เป็นวันใหม่ในไทยแล้ว: วันที่ต้องเป็นวันตาม Asia/Bangkok และปี พ.ศ. เฉพาะภาษาไทย (เทสในงาน 1)
- คีย์ที่อังกฤษหรือจีนยังไม่มี: ต้องได้ข้อความไทย ไม่ใช่คีย์ (เทสในงาน 1)
- ค่าภาษาที่ไม่อยู่ในสามค่า: ปฏิเสธและไม่บันทึก ผู้ใช้อีกคนไม่เปลี่ยนตาม (เทสในงาน 2 รันเมื่อมีฐานข้อมูลเทส)
- มีทั้งภาษาบัญชีและคุกกี้: ใช้ภาษาบัญชี คุกกี้เสียให้ใช้ไทย (เทสในงาน 3)
- ชื่อที่คนพิมพ์ถูกส่งเข้า `translate` โดยไม่ตั้งใจไม่ได้ เพราะไม่มีคีย์สำหรับชื่อเหล่านั้น (งาน 6–7 ห้ามใส่ชื่อข้อมูลในพจนานุกรม)

---

### Task 1: พจนานุกรม วันที่ และหน่วยเงิน

**Files:**
- Create: `src/i18n/index.ts`
- Create: `src/i18n/messages.ts`
- Test: `tests/ui/i18n.test.ts`

**Interfaces:**
- Consumes: ไม่มี
- Produces:
  - `LANGUAGES = ["th", "en", "zh-Hant"] as const`
  - `type Language`
  - `isLanguage(value: unknown): value is Language`
  - `type MessageKey`
  - `translate(language: Language, key: MessageKey): string`
  - `formatDate(language: Language, at: Date): string`
  - `formatDateTime(language: Language, at: Date): string`
  - `moneyUnit(language: Language): string`
  - `LANGUAGE_LABEL: Record<Language, string>` เป็น `{ th: "ไทย", en: "English", "zh-Hant": "繁體中文" }`

- [ ] **Step 1: เขียนเทสที่ล้มเหลว**

ค่าที่ต้องล็อก: `translate("en", key)` เมื่ออังกฤษไม่มีคีย์นั้นได้ข้อความไทย คีย์ที่มีครบสามภาษาได้คนละข้อความ `formatDate` ของ `2026-11-27T04:18:00Z` เป็น `27 พ.ย. 2569` / `27 Nov 2026` / `2026年11月27日` ของ `2026-11-26T17:30:00Z` เป็นวันที่ 27 ไม่ใช่ 26 `formatDateTime` ต่อท้าย ` 00:30` แบบ 24 ชั่วโมง `moneyUnit` เป็น `บาท` / `baht` / `泰銖` `isLanguage("zh-Hans")` เป็น false

- [ ] **Step 2: รัน `npx vitest run tests/ui/i18n.test.ts` ให้ล้มเหลวเพราะยังไม่มีโมดูล**

- [ ] **Step 3: ทำให้ผ่าน** พจนานุกรมไทยเป็นแหล่งของ `MessageKey` อังกฤษและจีนเป็น `Partial` วันที่ใช้ `bangkokDate` จาก `src/lib/time.ts` งานนี้ใส่เฉพาะคีย์ของตัวเลือกภาษา (`language.label`) เพื่อให้เทสมีคีย์จริง คีย์ของหน้าจอเพิ่มในงาน 4 และ 6

- [ ] **Step 4: รันเทสเดิมให้ผ่าน**

### Task 2: ภาษาของบัญชี

**Files:**
- Modify: `prisma/schema.prisma` (`UserPreference.language` `String @default("th") @map("language")`)
- Create: `prisma/migrations/20261127140000_user_language/migration.sql`
- Modify: `src/modules/identity/internal/preferences.ts`
- Modify: `src/modules/identity/internal/errors.ts` เพิ่ม `INVALID_LANGUAGE`
- Modify: `src/modules/identity/index.ts` ส่งออก `getLanguage`, `setLanguage`, `LANGUAGES` ไม่ส่งชื่อซ้ำกับ i18n ให้ส่ง `DISPLAY_LANGUAGES` เป็นชื่อใน identity หรือ re-export `Language` จาก i18n แล้วใช้ `isLanguage` ของ i18n
- Test: `tests/identity/preferences.test.ts` เพิ่มกลุ่ม `display language`

**Interfaces:**
- Consumes: `Language`, `isLanguage` จากงาน 1
- Produces: `getLanguage(tx, userId): Promise<Language>` ค่าเริ่มต้น `th` และค่าที่เก็บแล้วเสียให้คืน `th` `setLanguage(tx, by, language): Promise<void>` ลง audit `action: "set_language"` `before`/`after` เป็น `{ language }` โยน `IdentityError` รหัส `INVALID_LANGUAGE` เมื่อค่านอกชุด

SQL ของ migration ใหม่เท่านั้น:

```sql
ALTER TABLE "user_preferences" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'th';
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_language_check" CHECK ("language" IN ('th', 'en', 'zh-Hant'));
```

- [ ] **Step 1: เขียนเทสสี่กรณีให้เหมือนกลุ่ม text size** ค่าเริ่มต้น `th` บันทึกและ audit สองครั้ง ค่านอกชุดไม่เปลี่ยนแถว และผู้ใช้คนที่สองไม่เปลี่ยนตาม
- [ ] **Step 2: เขียนโค้ดและไฟล์ migration ห้ามรัน `prisma migrate` และห้ามรันเทสกลุ่มนี้จนกว่าผู้ใช้สั่งใช้ฐานข้อมูลเทส**

### Task 3: เลือกว่าจะใช้ภาษาบัญชีหรือคุกกี้

**Files:**
- Create: `src/i18n/resolve.ts`
- Test: `tests/ui/i18n.test.ts` เพิ่มกรณี resolve

**Interfaces:**
- Consumes: `Language`, `isLanguage`
- Produces: `LANGUAGE_COOKIE = "pungtaokong-language"` และ `resolveDisplayLanguage(input: { account?: unknown; cookie?: unknown }): Language` ใช้ `account` เมื่อเป็นภาษาที่อนุญาต ไม่งั้นใช้ `cookie` เมื่ออนุญาต ไม่งั้น `th`

- [ ] **Step 1: เทสสี่กรณี** บัญชี `en` กับคุกกี้ `th` ได้ `en` ไม่มีบัญชีแต่คุกกี้ `zh-Hant` ได้ `zh-Hant` ทั้งคู่เสียได้ `th` บัญชี `zh-Hans` กับคุกกี้ `en` ได้ `en`
- [ ] **Step 2: รันเทสให้ล้มเหลว แล้วทำให้ผ่าน**

### Task 4: แถบเลือกภาษา

**Files:**
- Create: `src/app/(app)/app/LanguageControl.tsx`
- Create: `src/app/(app)/app/LanguageControl.module.css`
- Modify: `src/app/(app)/app/UserMenu.tsx`
- Modify: `src/app/(app)/app/UserMenu.module.css` (ใช้คลาส `.size` เดิมกับแถบภาษา)
- Modify: `src/app/(app)/app/AppShell.tsx`
- Modify: `src/app/(app)/app/actions.ts`
- Modify: `src/app/(public)/login/LoginForm.tsx`
- Modify: `src/app/(public)/login/page.tsx`
- Test: `tests/ui/app-shell.test.tsx`, `tests/ui/login` ถ้ามีไฟล์เทสล็อกอินอยู่แล้วให้เติมที่ไฟล์นั้น

**Interfaces:**
- Consumes: `LANGUAGE_LABEL`, `LANGUAGES`, `setLanguage`
- Produces: `LanguageControl` รับ `language` และ `onChange(language)` ปุ่มสามปุ่ม `aria-pressed` ชื่อปุ่มเป็น ไทย / English / 繁體中文 กลุ่มมีชื่อเข้าถึงได้จากคำว่าภาษาในภาษานั้น (`ภาษา` / `Language` / `語言`) `setLanguageAction(language)` บันทึกบัญชีแล้วตั้งคุกกี้ `LANGUAGE_COOKIE` `setPublicLanguageAction(language)` ตั้งเฉพาะคุกกี้สำหรับหน้าเข้าสู่ระบบ

แถบอยู่ในการ์ดเมนูผู้ใช้เหนือขนาดตัวอักษร และอยู่บนการ์ดหน้าเข้าสู่ระบบ เปลี่ยนแล้วทั้งหน้าใช้ภาษานั้น (บัญชีเรียก `router.refresh()` หลังบันทึกสำเร็จ หน้าสาธารณะ refresh หลังตั้งคุกกี้)

- [ ] **Step 1: เทสโครงหลังบ้าน** เปิดเมนูผู้ใช้แล้วเห็นสามปุ่ม ปุ่มภาษาปัจจุบัน `aria-pressed=true` กด English แล้วเรียก action ด้วย `en` และเมนูไม่ปิด
- [ ] **Step 2: ทำให้ผ่านโดยยังไม่ต้องแปลทั้งแอป**

### Task 5: `lang` และฟอนต์จีน

**Files:**
- Modify: `src/app/layout.tsx` อ่านคุกกี้แล้วใส่ `<html lang>`
- Modify: `src/ui/base.css` เพิ่ม `@fontsource/noto-sans-tc` น้ำหนัก 400–700 และ `html[lang="zh-Hant"] body { font-family: "Noto Sans TC", "Noto Sans Thai", system-ui, sans-serif; }`
- Modify: `package.json` เพิ่ม `@fontsource/noto-sans-tc` รุ่น major เดียวกับ noto-sans-thai (`5.x`)

- [ ] **Step 1: ติดตั้งแพ็กเกจฟอนต์และใส่ `lang` จากคุกกี้** คุกกี้เสียใช้ `th` ไม่เขียนเทสเบราว์เซอร์ในงานนี้

### Task 6: คำของโครงหลังบ้าน หน้าแรก และหน้าเข้าสู่ระบบ

**Files:**
- Modify: `src/i18n/messages.ts`
- Modify: `src/app/(app)/app/AppShell.tsx`, `NavLinks.tsx`, `nav.ts` (ป้ายเมนู), `SignOutButton.tsx`, `TextSizeControl.tsx`, `UserMenu.tsx`
- Modify: `src/app/(app)/app/(guarded)/page.tsx`, `HomeClock.tsx`
- Modify: `src/app/(public)/login/LoginForm.tsx`, `src/app/(public)/page.tsx`, `src/app/(public)/content.ts` (คำต้อนรับสามภาษา ชื่อมูลนิธิคงเดิม)
- Modify: `src/ui/StatusBadge.tsx` ให้รับ `language` หรืออ่านจากบริบทที่ส่งลงมา ห้ามให้ป้ายสถานะแปลชื่อที่ผู้ใช้พิมพ์
- Test: เทสเดิมอ่านข้อความไทยต้องยังผ่านเพราะค่าเริ่มต้นเป็นไทย เพิ่มหนึ่งเทสที่ภาษา `en` แล้วเมนู "ภาพรวม" เป็นคำอังกฤษ

ป้ายเมนูที่มาจาก `navItemsFor` วันนี้เป็นภาษาไทยตายตัว ให้เก็บคีย์ใน `NavItem` (`labelKey: MessageKey`) แล้วแปลตอนเรนเดอร์

- [ ] **Step 1: เพิ่มคีย์สามภาษาให้ครบทุกข้อความในไฟล์นี้ แล้วสลับหน้าจอมาใช้ `translate`**
- [ ] **Step 2: รัน `npx vitest run tests/ui/app-shell.test.tsx tests/ui/home.test.tsx tests/ui/i18n.test.ts`**

### Task 7: คำของระบบที่เหลือ

**Files:** ทุกไฟล์ใน `src/app/(app)/app/(guarded)` และ `src/ui` ที่ยังมีข้อความระบบเป็นภาษาไทยตายตัว รวมข้อความผิดพลาดที่ผู้ใช้เห็นจาก server action ห้ามแปลข้อความที่อ่านจากฐานข้อมูล

- [ ] **Step 1: ย้ายข้อความเหล่านั้นเข้า `messages.ts` ทั้งสามภาษา แล้วเรียก `translate` ด้วยภาษาของคำขอ** หน้าเซิร์ฟเวอร์ใช้ `resolveDisplayLanguage` จากภาษาบัญชี องค์ประกอบลูกที่ใช้สถานะโต้ตอบรับ `language` เป็นพร็อพจากหน้าแม่
- [ ] **Step 2: รัน `npm run lint` และ `npx vitest run tests/ui`** อย่ารัน `npm test` ทั้งชุดถ้ามันจะสั่ง `prisma migrate deploy` หลังมีไฟล์ migration ใหม่ จนกว่าผู้ใช้จะสั่งใช้ฐานข้อมูล
- [ ] **Step 3: รัน `npm run build`**

ไม่ commit
