# Phase 1 UI Shell and Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: ใช้ `/implement` (หนึ่งงานต่อหนึ่ง task) หรือ `/implement-spec` (หลาย task) ตาม `ai-workflow.mdc` และใช้ `tdd` ทุก task ขั้นตอนใช้ checkbox (`- [ ]`) ติดตามผล

**Goal:** ให้เจ้าหน้าที่เข้าระบบได้จริงบนทัชสกรีน: หน้าแรกสาธารณะ, เข้าสู่ระบบ (passkey / รหัสผ่าน / TOTP), โครงหลังบ้าน `/app` ที่มีเมนู ขนาดตัวอักษรปรับได้ และออกจากระบบเมื่อไม่ใช้งาน, หน้าตั้งค่าความปลอดภัยของบัญชี, และหน้าจัดการผู้ใช้กับสิทธิ์สำหรับผู้ดูแลระบบ

**Architecture:** หน้าจอเป็น Server Component บางๆ ที่เรียกเฉพาะ `index.ts` / `server.ts` ของโมดูล; การเข้าสู่ระบบและตั้งค่า passkey/TOTP ใช้ Better Auth client ในเบราว์เซอร์; การเปลี่ยนข้อมูลผู้ใช้ผ่าน server action ที่เรียก `requireActor` เองทุกครั้ง (ห้ามพึ่ง layout อย่างเดียว) กฎจริงอยู่ในโมดูล `identity` ไม่ใช่หน้าจอ

**Tech Stack:** Next.js 16 (App Router), React 19, Better Auth client (`passkeyClient`, `twoFactorClient`), CSS Modules + CSS variables, `lucide-react`, `@fontsource/noto-sans-thai`, `qrcode.react`, Vitest + jsdom + Testing Library

**Spec:** `design-system/pungtaokong/MASTER.md` (ใช้ทั้งไฟล์; ไม่มี page override เพราะทุกหน้าในแผนนี้ใช้กฎของ Master ตรงๆ), `docs/design/phase-1-design.md` ข้อ 2, 7, 8, `docs/superpowers/plans/2026-11-26-phase-1-foundation.md` (Task 6–7), `GLOSSARY.md`

## ขอบเขตและสิ่งที่ไม่ทำ

แผนนี้คือชุดที่ 2 ของ Phase 1 ส่วน **หน้าตั้งค่าหมวดหมู่ ผังบัญชี และวงเงินอนุมัติ** ที่ระบุไว้ในแผนที่ 2 เดิม ย้ายไปเป็นแผนของตัวเองหลังแผนนี้ (ใช้ `settings` และ `ledger` ที่มีแล้ว ไม่เกี่ยวกับการเข้าระบบ) หน้าคิวตรวจ/อนุมัติ ฟอร์ม wizard และ page override ของฟอร์มรายจ่ายเขียนพร้อมแผนของโมดูลรายการ ไม่ทำในนี้ ไม่มีหน้าลืมรหัสผ่านทางอีเมล (ไม่มีระบบส่งอีเมล; ผู้ดูแลระบบตั้งรหัสผ่านใหม่ให้ผ่านหน้าจัดการผู้ใช้ — ดูข้อที่ต้องยืนยัน)

## Global Constraints

- ทุกข้อใน `MASTER.md`: ปุ่ม/ช่องกรอก/แถวรายการสูงอย่างน้อย `56px`; องค์ประกอบกดได้อื่นอย่างน้อย `48 x 48px`; ช่องว่างระหว่างองค์ประกอบกดได้อย่างน้อย `12px` (แนะนำ `16px`); ตัวอักษรหลัก `20px` ไม่มีตัวอักษรเล็กกว่า `18px`; ฟอนต์ Noto Sans Thai; ไอคอน Lucide ต้องมีข้อความกำกับเสมอ; ปุ่มใช้คำกริยา ห้าม "ตกลง"/"OK"; ข้อความแจ้งผลไม่หายเอง; ห้ามบล็อกการวาง (paste); ไม่มีแอนิเมชันเกิน 250ms; เคารพ `prefers-reduced-motion`
- ศัพท์บนหน้าจอเป็นไทยทั่วไปตามตาราง Vocabulary ใน `MASTER.md` (ชื่อบทบาทบนหน้าจอ ดู Task 4)
- ผลลัพธ์การเข้าสู่ระบบล้มเหลวเป็นข้อความทั่วไปเดียว ไม่บอกว่าอีเมลมีในระบบหรือไม่ (`MASTER.md` หัวข้อ Front Page and Login)
- `/` และ `/login` เป็นหน้าสาธารณะเดียว ไม่มีข้อมูลการเงิน; `/login` และ `/app/*` ต้องมี `robots: noindex`
- กฎโปรเจกต์เดิมยังใช้: UUID เป็น PK, `timestamptz`, ห้ามแก้ migration เดิม, ห้ามอ่าน/แสดง/commit `.env*`, ห้ามรันกับฐานข้อมูลนอกที่ผู้ใช้อนุญาต, ทุกการเปลี่ยนแปลงลง audit, interface ข้ามโมดูลผ่าน `index.ts` / `server.ts`
- เทสที่ต้องใช้ฐานข้อมูลใช้ `withRollback`; ผู้ใช้ทดสอบที่สร้างผ่าน Better Auth/ตรง Prisma ต้องลบทิ้งใน `afterAll` (แบบเดียวกับ `tests/identity/roles.test.ts`)

## โมดูลกลางที่แผนนี้แตะ (ตาม `ai-workflow.mdc` ต้องระบุก่อนลงมือ)

- `identity` (auth + permissions + audit): เพิ่ม `createUser`, `listUsers`, `bootstrapAdmin`, `requireSession`, ความชอบผู้ใช้ (ขนาดตัวอักษร), กฎ `LAST_ADMIN` ใน `assignRoles`, ตั้งอายุ session และความยาวรหัสผ่านขั้นต่ำใน `auth.ts`
- `db`: migration ใหม่ 1 ไฟล์ (`user_preferences`) ผ่าน `--create-only` ห้ามรันกับฐานข้อมูลจนกว่าผู้ใช้สั่ง (เกต G1 เดิมอนุญาตเฉพาะฐานท้องถิ่น `pungtaokong`)
- `audit`: เรียกใช้เท่านั้น ไม่แก้

## Review Focus

1. อีเมลที่ไม่มีในระบบกับรหัสผ่านผิด ต้องได้ข้อความเหมือนกันทุกตัวอักษร (Task 4)
2. เข้า `/app/*` โดยไม่มี session ต้องถูกส่งไป `/login`; เรียก server action โดยไม่มี session ต้องล้มเหลวแม้ไม่ผ่าน layout (Tasks 5, 7)
3. ผู้อนุมัติหรือผู้ดูแลระบบที่ยังไม่เปิด TOTP ต้องเข้าได้เฉพาะ `/app/account/security` (Task 5)
4. ผู้ดูแลระบบถอดบทบาท `system_admin` ของตัวเองทั้งที่เป็นคนสุดท้าย ต้องถูกปฏิเสธ ไม่งั้นระบบไม่มีคนจัดการผู้ใช้ (Task 2)
5. กดปุ่มยืนยันซ้ำเร็วๆ ต้องไม่ส่งสองครั้ง (ปุ่มหยุดทำงานระหว่างส่ง) และรหัสผ่านต้องไม่ปรากฏใน audit log หรือ error (Tasks 1, 2, 7)

---

## โครงสร้างไฟล์

```
src/lib/time.ts                                  (+ formatThaiDate)
src/ui/tokens.css, src/ui/base.css               tokens และ reset ตาม MASTER.md
src/ui/{Button,TextField,Banner,Card,ConfirmDialog}.tsx + *.module.css
src/lib/auth-client.ts                           Better Auth client (เบราว์เซอร์)
src/modules/identity/internal/{users.ts,preferences.ts}   (ใหม่)
src/modules/identity/{index.ts,server.ts}        (เพิ่ม export)
scripts/create-admin.ts                          npm run admin:create
src/app/layout.tsx                               (โหลดฟอนต์ + tokens)
src/app/(public)/page.tsx                        หน้าแรก
src/app/(public)/login/{page.tsx,LoginForm.tsx,messages.ts}
src/app/(app)/app/layout.tsx                     ต้องมี session + เมนู + IdleGuard + ขนาดตัวอักษร
src/app/(app)/app/nav.ts, IdleGuard.tsx, idle.ts
src/app/(app)/app/(guarded)/layout.tsx           requireActor (ต้องผ่าน 2FA ตามบทบาท)
src/app/(app)/app/(guarded)/page.tsx             ภาพรวม
src/app/(app)/app/(guarded)/settings/users/{page.tsx,actions.ts,new/page.tsx,[id]/page.tsx,labels.ts}
src/app/(app)/app/account/security/{page.tsx,SecurityPanel.tsx}   อยู่นอก (guarded) เพื่อตั้ง TOTP ได้ก่อน
prisma/migrations/*_user_preferences/migration.sql
tests/ui/*.test.tsx, tests/identity/{users,preferences}.test.ts, tests/lib/time.test.ts
```

---

### Task 1: เครื่องมือทดสอบหน้าจอ, design tokens และชิ้นส่วนพื้นฐาน

**Files:**
- Modify: `package.json` (dev: `jsdom`, `@testing-library/react`, `@testing-library/user-event`; dep: `lucide-react`, `@fontsource/noto-sans-thai`), `vitest.config.mts` (`include: ["tests/**/*.test.{ts,tsx}"]`), `src/app/layout.tsx`
- Create: `src/ui/tokens.css`, `src/ui/base.css`, `src/ui/Button.tsx`, `src/ui/TextField.tsx`, `src/ui/Banner.tsx`, `src/ui/Card.tsx` (+ `.module.css` ของแต่ละตัว)
- Test: `tests/ui/primitives.test.tsx` (ไฟล์เทสหน้าจอใช้ `// @vitest-environment jsdom`)

**Interfaces:**
- Produces:
  - `Button({ variant?: 'primary'|'secondary'|'destructive'; icon: LucideIcon; pending?: boolean; children: string; ...button props })` — ต้องมี `icon` และข้อความ; `pending` ทำให้ `disabled` และ `aria-busy="true"`
  - `TextField({ label: string; helper?: string; error?: string; ...input props })` — `<label>` ผูกกับ input; ถ้ามี `error` ตั้ง `aria-invalid` และ `aria-describedby` ไปที่ข้อความ; ไม่บล็อก paste
  - `Banner({ tone: 'success'|'error'|'warning'; children })` — `role="alert"` สำหรับ error, `role="status"` ที่เหลือ; ไม่หายเอง; มีไอคอนและไม่ใช้สีอย่างเดียว
  - `Card({ children })`
  - CSS variables: สีทั้งหมดตามตาราง `MASTER.md`; ขนาดตัวอักษร `--fs-body`, `--fs-small`, `--fs-h1`, `--fs-h2`, `--fs-h3`, `--fs-money` = `calc(<ขนาดตาม MASTER> * var(--text-scale, 1))` ที่รากเป็น `rem`; `--control-height: 56px`; ระยะ `--space-xs..2xl` (8/12/20/32/48/64)

- [ ] **Step 1:** ติดตั้งแพ็กเกจและตั้ง `vitest.config.mts` ให้รันไฟล์ `.tsx`; รัน `npm test` ต้องยังผ่านทั้งหมด
- [ ] **Step 2: เทส** (`tests/ui/primitives.test.tsx`): `Button renders its label and icon with accessible name equal to the label`; `Button with pending is disabled and aria-busy, and a second click does not call onClick`; `TextField label is associated with the input (getByLabelText)`; `TextField with error sets aria-invalid and describes the input with the message`; `TextField accepts a pasted value` (user.paste); `Banner error has role alert and success has role status and neither disappears after 15 seconds` (fake timers)
- [ ] **Step 3:** รันเทส Expected: FAIL
- [ ] **Step 4:** Implement ชิ้นส่วนและ `tokens.css`/`base.css` ตาม `MASTER.md` (ปุ่ม/ช่อง `min-height: var(--control-height)`, radius 12px, วงโฟกัส 3px, `prefers-reduced-motion` ปิด transition); `layout.tsx` import ฟอนต์ `@fontsource/noto-sans-thai` น้ำหนัก 400/500/600/700 subset thai+latin
- [ ] **Step 5:** รัน `npx vitest run tests/ui`, `npm run lint`, `npm run build` Expected: ผ่าน
- [ ] **Step 6: Commit** `feat(ui): design tokens and touch-first primitives`

---

### Task 2: `identity` — สร้างผู้ใช้ รายชื่อผู้ใช้ และผู้ดูแลระบบคนแรก

**Files:**
- Create: `src/modules/identity/internal/users.ts`, `scripts/create-admin.ts`
- Modify: `src/modules/identity/index.ts`, `src/modules/identity/internal/errors.ts` (เพิ่ม code), `src/modules/identity/internal/roles.ts` (กฎ `LAST_ADMIN`), `src/modules/identity/internal/auth.ts` (`minPasswordLength: 10`), `package.json` (`admin:create`)
- Test: `tests/identity/users.test.ts`, แก้ `tests/identity/roles.test.ts`

**Interfaces:**
- Consumes: `can`, `audit.record`, `auth.$context.password.hash` (ชั้น server เท่านั้น), `prisma` ผ่าน `tx`
- Produces:
  - `identity.createUser(tx, by: Actor, u: { name: string; email: string; password: string }): Promise<{ userId: string }>` — ต้องมี `users.manage`; สร้างแถว `users` + `auth_accounts` (providerId `credential`, รหัสผ่านที่ hash แล้ว, `emailVerified: true`) ใน `tx` เดียวกับ audit; อีเมลทำเป็นตัวพิมพ์เล็กและตัดช่องว่าง; audit `entityType: 'user'`, `action: 'create'`, `after` ไม่มีรหัสผ่าน
  - `identity.resetPassword(tx, by: Actor, userId: string, newPassword: string, reason: string): Promise<void>` — ต้องมี `users.manage`; เปลี่ยน hash ใน `auth_accounts`, ลบ session ทั้งหมดของผู้ใช้นั้น, audit `action: 'reset_password'` (ไม่ใส่รหัสผ่าน)
  - `identity.listUsers(tx, by: Actor): Promise<{ id: string; name: string; email: string; roles: Role[]; twoFactorEnabled: boolean; createdAt: Date }[]>` — ต้องมี `users.manage`; เรียงตามชื่อ
  - `identity.bootstrapAdmin(tx, u: { name: string; email: string; password: string }): Promise<{ userId: string }>` — ใช้ได้เมื่อยังไม่มีผู้ใช้ที่มีบทบาท `system_admin` เท่านั้น; ให้บทบาท `system_admin`; audit ไม่มี actor
  - เพิ่ม `IdentityErrorCode`: `'WEAK_PASSWORD' | 'EMAIL_TAKEN' | 'INVALID_EMAIL' | 'ALREADY_BOOTSTRAPPED' | 'LAST_ADMIN'`
  - `assignRoles`: ถ้าผลลัพธ์ทำให้ไม่เหลือผู้ใช้ `system_admin` เลย โยน `LAST_ADMIN`
  - รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร (ตรวจในโมดูลด้วย ไม่พึ่งแค่ Better Auth)

- [ ] **Step 1: เทส** (`users.test.ts`): `system_admin can create a user who can then sign in with that password` (ใช้ `auth.api.signInEmail`); `createUser audits without the password`; `non system_admin gets FORBIDDEN`; `duplicate email in different case fails EMAIL_TAKEN`; `password shorter than 10 fails WEAK_PASSWORD`; `malformed email fails INVALID_EMAIL`; `listUsers returns roles and twoFactorEnabled and requires users.manage`; `resetPassword lets the user sign in with the new password only and removes old sessions`; `bootstrapAdmin works once then fails ALREADY_BOOTSTRAPPED`; `bootstrapAdmin result has system_admin role`; ใน `roles.test.ts`: `removing the last system_admin role fails LAST_ADMIN` และ `removing it is allowed when another system_admin exists`
  - เนื่องจาก `bootstrapAdmin` ขึ้นกับว่ามี `system_admin` อยู่แล้วหรือไม่ เทสต้องรันใน `withRollback` และเตรียมสถานะเอง (ลบ/สร้าง role ใน tx) ไม่พึ่งข้อมูลจริงในฐาน
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement ตาม Interfaces; ตรวจรหัสผ่านก่อนแตะฐานข้อมูล
- [ ] **Step 4:** เขียน `scripts/create-admin.ts`: รับ `--name` และ `--email` จากอาร์กิวเมนต์ ถามรหัสผ่านสองครั้งแบบไม่แสดงตัวอักษร เรียก `withTransaction(bootstrapAdmin)` พิมพ์ผลเป็นข้อความสั้น ไม่พิมพ์รหัสผ่าน; `package.json` เพิ่ม `"admin:create": "tsx scripts/create-admin.ts"` (**ห้ามรันสคริปต์นี้เองจนกว่าผู้ใช้สั่ง** เพราะเขียนข้อมูลจริงลงฐาน)
- [ ] **Step 5:** รัน `npx vitest run tests/identity`, `npm run lint`, `npx tsc --noEmit` Expected: ผ่าน
- [ ] **Step 6: Commit** `feat(identity): create users, reset password, bootstrap first admin`

---

### Task 3: `identity` — session แบบเบา และความชอบผู้ใช้ (ขนาดตัวอักษร)

**Files:**
- Create: `src/modules/identity/internal/preferences.ts`, migration `*_user_preferences/migration.sql`
- Modify: `prisma/schema.prisma` (`UserPreference`: `userId @id @db.Uuid` → `User` (cascade), `textSize String @default("normal")`, `updatedAt`), `src/modules/identity/server.ts`, `src/modules/identity/index.ts`, `src/modules/identity/internal/auth.ts` (`session.expiresIn: 8 * 60 * 60`, `updateAge: 15 * 60`)
- Test: `tests/identity/preferences.test.ts`, แก้ `tests/identity/roles.test.ts` (ส่วน `requireActor`)

**Interfaces:**
- Produces:
  - `type TextSize = 'normal' | 'large' | 'xlarge'` (20 / 24 / 28 px)
  - `identity.getTextSize(tx, userId: string): Promise<TextSize>` — ไม่มีแถว = `'normal'`
  - `identity.setTextSize(tx, by: Actor, size: TextSize): Promise<void>` — ตั้งให้ตัวเองเท่านั้น (ใช้ `by.id`); ค่านอกรายการโยน `IdentityError` code `INVALID_TEXT_SIZE`; ลง audit
  - `requireSession(headers: Headers): Promise<{ actor: Actor; name: string; email: string; twoFactorEnabled: boolean }>` (ใน `server.ts`) — โยน `UNAUTHENTICATED` เท่านั้น ไม่ตรวจ 2FA; `requireActor` เรียกฟังก์ชันนี้แล้วตรวจ `requiresTwoFactor` (พฤติกรรมเดิม)
  - เพิ่ม `IdentityErrorCode`: `'INVALID_TEXT_SIZE'`
  - DB: `user_preferences.text_size` CHECK ใน `('normal','large','xlarge')`

- [ ] **Step 1: เทส**: `getTextSize defaults to normal`; `setTextSize persists and is audited`; `setTextSize rejects values outside the list (INVALID_TEXT_SIZE)`; `setTextSize only changes the caller's own row`; DB `raw insert of an unknown text_size fails`; `requireSession returns actor and twoFactorEnabled for an approver without TOTP while requireActor still throws TWO_FACTOR_REQUIRED`; `requireSession throws UNAUTHENTICATED without a cookie`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** `prisma migrate dev --create-only --name user_preferences` (ผ่านเกต G1) เติม CHECK; ตรวจ SQL ที่ Prisma สร้าง ห้ามแก้ migration เดิม; แล้ว `prisma migrate deploy` + `prisma generate` เฉพาะฐานท้องถิ่นที่ผู้ใช้อนุญาต
- [ ] **Step 4:** Implement ตาม Interfaces; ปรับ `requireActor` ให้ใช้ `requireSession`
- [ ] **Step 5:** รัน `npx vitest run tests/identity`, `npm run lint`, `npx tsc --noEmit` Expected: ผ่าน
- [ ] **Step 6: Commit** `feat(identity): lightweight session guard and text size preference`

---

### Task 4: หน้าแรกสาธารณะและหน้าเข้าสู่ระบบ

**Files:**
- Create: `src/lib/auth-client.ts`, `src/app/(public)/page.tsx`, `src/app/(public)/login/page.tsx`, `src/app/(public)/login/LoginForm.tsx`, `src/app/(public)/login/messages.ts`
- Modify: `src/app/page.tsx` (ลบ placeholder เดิม ย้ายไป `(public)`)
- Test: `tests/ui/login.test.tsx`, `tests/ui/login-messages.test.ts`, `tests/ui/public-pages.test.tsx`

**Interfaces:**
- Consumes: `Button`, `TextField`, `Banner`, `Card` (Task 1); Better Auth client
- Produces:
  - `authClient` = `createAuthClient({ plugins: [passkeyClient(), twoFactorClient({ onTwoFactorRedirect })] })` (ใช้เฉพาะในคอมโพเนนต์ client)
  - `loginMessage(kind: 'invalid_credentials' | 'invalid_code' | 'locked' | 'passkey_failed' | 'network'): string` — ข้อความไทยทั่วไป; `invalid_credentials` = "อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง"
  - `LoginForm` ขั้นตอน: เลือกวิธี → (passkey | อีเมล+รหัสผ่าน) → (ถ้าต้อง TOTP) กรอกรหัส 6 หลัก; ปุ่ม `เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้า`, `เข้าสู่ระบบ`, `แสดงรหัสผ่าน`/`ซ่อนรหัสผ่าน`, `ยืนยันรหัส`, `กลับหน้าแรก`; ช่องอีเมล `autocomplete="username"`, รหัสผ่าน `autocomplete="current-password"`, รหัส TOTP `autocomplete="one-time-code" inputmode="numeric"`; สำเร็จแล้วไป `/app`
  - หน้า `/`: ชื่อมูลนิธิ ข้อความสั้น 1–2 ประโยค ปุ่มใหญ่ "เข้าสู่ระบบ" (ลิงก์ไป `/login`) ไม่มีข้อมูลการเงิน/สไลด์/ป๊อปอัป; `/login` มี `metadata.robots = { index: false, follow: false }`
  - ชื่อมูลนิธิและข้อความต้อนรับ: ใช้ข้อความชั่วคราว "มูลนิธิ" และคำอธิบาย 1 ประโยคในไฟล์เดียว (`src/app/(public)/content.ts`) ให้ผู้ใช้แก้ — ดูข้อที่ต้องยืนยัน

- [ ] **Step 1: เทส** (mock `authClient` ด้วย `vi.mock`): `wrong password and unknown email show the identical message` (เทียบข้อความสองกรณีเท่ากันทุกตัวอักษร); `a TOTP challenge response shows the code field with one-time-code and numeric input`; `submitting disables the button and ignores a second click`; `wrong code keeps the typed email and shows the invalid code message under the field`; `passkey failure shows the passkey message and leaves the password option visible`; `show password button toggles the input type and has a text label`; `successful sign-in navigates to /app`; `home page has a Login link to /login and renders no currency amounts` (ไม่มีรูปแบบ `\d+\.\d{2}` หรือคำ "บาท"); `login page exports robots noindex`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement หน้าและฟอร์ม; แปลง error ของ Better Auth ทุกชนิดที่เกี่ยวกับตัวตนเป็น `invalid_credentials` เดียว; `429` เป็น `locked` พร้อมบอกให้รอ
- [ ] **Step 4:** รัน `npx vitest run tests/ui`, `npm run lint`, `npm run build` Expected: ผ่าน
- [ ] **Step 5: Commit** `feat(ui): public front page and sign-in`

---

### Task 5: โครงหลังบ้าน `/app` (guard, เมนู, ขนาดตัวอักษร, ออกเมื่อไม่ใช้งาน, ภาพรวม)

**Files:**
- Create: `src/app/(app)/app/layout.tsx`, `src/app/(app)/app/nav.ts`, `src/app/(app)/app/idle.ts`, `src/app/(app)/app/IdleGuard.tsx`, `src/app/(app)/app/TextSizeControl.tsx`, `src/app/(app)/app/actions.ts`, `src/app/(app)/app/(guarded)/layout.tsx`, `src/app/(app)/app/(guarded)/page.tsx`
- Modify: `src/lib/time.ts` (+ `formatThaiDate`)
- Test: `tests/ui/nav.test.ts`, `tests/ui/idle.test.ts`, `tests/ui/app-shell.test.tsx`, `tests/lib/time.test.ts`, `tests/ui/guard.test.ts`

**Interfaces:**
- Consumes: `requireSession`, `requireActor`, `getTextSize`, `setTextSize`, `can`, `approval.listByStatus`
- Produces:
  - `type NavItem = { href: string; label: string; icon: LucideIcon }` และ `navItemsFor(actor: Actor): NavItem[]` — `ภาพรวม` (`/app`) และ `บัญชีของฉัน` (`/app/account/security`) สำหรับทุกคน; `ผู้ใช้และสิทธิ์` (`/app/settings/users`) เมื่อ `can(actor,'users.manage')`; ไม่เกิน 5 รายการ; เมนูของโมดูลถัดไปเพิ่มในแผนของโมดูลนั้น (ไม่แสดงลิงก์ไปหน้าที่ยังไม่มี)
  - `idleState(lastActivityAt: number, now: number, limits: { warnAfterMs: number; logoutAfterMs: number }): 'active' | 'warn' | 'logout'`; ค่าเริ่มต้น `warn` ที่ 13 นาที, `logout` ที่ 15 นาที (เตือน 2 นาทีก่อนตาม `MASTER.md`)
  - `IdleGuard`: กิจกรรม = pointerdown/keydown/touchstart; เมื่อ `warn` แสดงกล่องใหญ่ พร้อมปุ่ม "ใช้งานต่อ" (รีเฟรช session แล้วนับใหม่) และบอกเวลาที่เหลือเป็นข้อความ; เมื่อ `logout` เรียก `authClient.signOut()` แล้วไป `/login`
  - `formatThaiDate(at: Date): string` เช่น `26 พ.ย. 2569` (ปี พ.ศ. เวลาไทย)
  - `layout.tsx` (ชั้นนอก): `requireSession` — ไม่มี session → `redirect('/login')`; แสดงแถบข้างซ้าย 280px (≥1024px) หรือแถบล่าง (<1024px) จาก `navItemsFor`; ตัวควบคุม `ขนาดตัวอักษร` (ปกติ/ใหญ่/ใหญ่มาก เป็นปุ่มเลือก) เรียก server action `setTextSizeAction` และตั้ง `--text-scale` (1 / 1.2 / 1.4) ที่ตัวห่อ; ปุ่ม "ออกจากระบบ"; `metadata.robots` noindex
  - `(guarded)/layout.tsx`: `requireActor`; `TWO_FACTOR_REQUIRED` → `redirect('/app/account/security?reason=2fa')`; `UNAUTHENTICATED` → `redirect('/login')`
  - `(guarded)/page.tsx` ภาพรวม: ทักทายด้วยชื่อ วันที่ไทย การ์ด "งานที่ต้องทำ" ตามบทบาท: ผู้ตรวจ (`can 'record.review'`) เห็นจำนวน `pending_review`; ผู้อนุมัติ (`can 'record.approve'`) เห็นจำนวน `pending_approval`; ไม่มีสิทธิ์ใดเลยเห็นข้อความ "ยังไม่มีงานที่ต้องทำ"; การ์ดแสดงจำนวนเท่านั้น (หน้าคิวมากับแผนของโมดูลรายการ)

- [ ] **Step 1: เทส**: `navItemsFor shows users link only with users.manage and never more than 5 items`; `idleState returns active, warn, logout at the boundaries (12:59, 13:00, 14:59, 15:00)`; `formatThaiDate renders 26 พ.ย. 2569 and uses Bangkok time at 17:30 UTC on 31 Dec` (ได้ 1 ม.ค. ปีถัดไป); `app shell renders sidebar items with text labels and a labelled sign-out button`; `IdleGuard shows the warning dialog with a Continue button at 13 minutes and signs out at 15` (fake timers, mock `authClient`); `TextSizeControl marks the current size with aria-pressed and calls the action with the chosen size`; `guarded layout redirects to /login when unauthenticated and to the security page on TWO_FACTOR_REQUIRED` (mock `requireActor` ให้โยน `IdentityError`); `home shows review count only for checkers and approval count only for approvers`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement; ทุก server action เรียก `requireSession` ของตัวเองก่อนแตะข้อมูล
- [ ] **Step 4:** รัน `npx vitest run tests/ui tests/lib`, `npm run lint`, `npm run build` Expected: ผ่าน
- [ ] **Step 5: Commit** `feat(ui): app shell with navigation, text size and idle sign-out`

---

### Task 6: หน้าตั้งค่าความปลอดภัยของบัญชี

**Files:**
- Create: `src/app/(app)/app/account/security/page.tsx`, `src/app/(app)/app/account/security/SecurityPanel.tsx`
- Test: `tests/ui/security-panel.test.tsx`

**Interfaces:**
- Consumes: `requireSession` (Task 3), `authClient.twoFactor.enable/verifyTotp`, `authClient.passkey.addPasskey/listUserPasskeys`, `authClient.changePassword`, `Banner`, `Button`, `TextField`, `Card`, `qrcode.react`
- Produces: หน้าที่เข้าได้เมื่อมี session แม้ยังไม่เปิด TOTP (นอก `(guarded)`) มีสามส่วนเป็นการ์ดแยก:
  1. **การยืนยันตัวตนสองชั้น (TOTP):** สถานะ เปิด/ยังไม่เปิด; ถ้า `?reason=2fa` แสดง Banner อธิบายว่าบทบาทนี้ต้องเปิดก่อนใช้งาน; ขั้นตอน: กรอกรหัสผ่านปัจจุบัน → แสดง QR และ **รหัสลับเป็นตัวอักษรให้คัดลอก** (ไม่บังคับสแกน) → กรอกรหัส 6 หลักยืนยัน → แสดงรหัสสำรองพร้อมปุ่ม "คัดลอกรหัสสำรอง" และปุ่ม "ฉันเก็บรหัสสำรองแล้ว" ก่อนปิดหน้านี้
  2. **ลายนิ้วมือหรือใบหน้า (passkey):** รายการ passkey ที่ลงทะเบียน (ชื่อ วันที่ไทย) และปุ่ม "เพิ่มลายนิ้วมือหรือใบหน้าบนเครื่องนี้"
  3. **เปลี่ยนรหัสผ่าน:** รหัสผ่านปัจจุบัน + ใหม่ (อย่างน้อย 10 ตัวอักษร บอกไว้ใต้ช่อง) ปุ่ม "เปลี่ยนรหัสผ่าน" แล้วออกจากเครื่องอื่นทั้งหมด

- [ ] **Step 1: เทส** (mock `authClient`): `shows the 2FA required banner when reason=2fa`; `TOTP setup shows the secret as selectable text next to the QR`; `entering a wrong code shows the plain Thai error under the field and keeps the typed digits`; `backup codes screen needs the confirm button before the panel returns to the status view`; `add passkey calls addPasskey once even when clicked twice quickly`; `password shorter than 10 shows the error before calling changePassword`; `a successful change shows a persistent success banner`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement; ข้อความผิดพลาดเป็นไทยทั่วไป ไม่แสดงข้อความดิบของ Better Auth
- [ ] **Step 4:** รัน `npx vitest run tests/ui`, `npm run lint`, `npm run build` Expected: ผ่าน
- [ ] **Step 5: Commit** `feat(ui): account security page (TOTP, passkey, password)`

---

### Task 7: หน้าจัดการผู้ใช้และสิทธิ์ (ผู้ดูแลระบบ)

**Files:**
- Create: `src/ui/ConfirmDialog.tsx` (+ css), `src/app/(app)/app/(guarded)/settings/users/{page.tsx,actions.ts,labels.ts}`, `.../users/new/page.tsx`, `.../users/[id]/page.tsx`
- Test: `tests/ui/confirm-dialog.test.tsx`, `tests/ui/users-labels.test.ts`, `tests/ui/users-actions.test.ts`, `tests/ui/users-pages.test.tsx`

**Interfaces:**
- Consumes: `requireActor`, `identity.listUsers/createUser/assignRoles/resetPassword`, `withTransaction`, `formatThaiDate`
- Produces:
  - `ConfirmDialog({ open; title: string; confirmLabel: string; cancelLabel?: string; requireReason?: boolean; onConfirm(reason?: string): void; onCancel(): void; pending?: boolean })` — ประโยคแรกบอกการกระทำเต็ม; ปุ่มสองปุ่มขนาดเท่ากัน ห่างกัน ≥24px; ไม่ปิดเมื่อแตะนอกกล่อง; `requireReason` บังคับกรอกเหตุผลก่อนกดยืนยันได้; โฟกัสอยู่ในกล่อง
  - `roleLabel(role: Role): string`: maker → "ผู้บันทึกรายการ", checker → "ผู้ตรวจสอบ", approver → "ผู้อนุมัติ", finance_admin → "ผู้ดูแลการเงิน", board → "กรรมการ", system_admin → "ผู้ดูแลระบบ"; `identityErrorMessage(code: IdentityErrorCode): string` ไทยทั่วไปครบทุก code
  - server actions (`'use server'`, คืน `{ ok: true } | { ok: false; message: string }` ไม่โยน error ดิบ): `createUserAction(input: { name; email; password })`, `assignRolesAction(input: { userId; roles: { role: Role; approverTier?: number }[]; reason: string })`, `resetPasswordAction(input: { userId; newPassword; reason })` — แต่ละตัวเรียก `requireActor(await headers())` เอง แล้ว `withTransaction`; ผิดสิทธิ์/ไม่มี session ได้ `{ ok: false }` ที่ไม่ทำอะไรกับฐานข้อมูล
  - หน้า `/app/settings/users`: รายการเป็นแถว (≥64px) ชื่อ อีเมล ป้ายบทบาท สถานะ TOTP (ไอคอน+ข้อความ) ลูกศร; ปุ่ม "เพิ่มผู้ใช้"; ผู้ใช้ไม่ใช่ `system_admin` เห็นข้อความไม่มีสิทธิ์ ไม่เห็นรายชื่อ
  - หน้าเพิ่มผู้ใช้: ชื่อ อีเมล รหัสผ่านเริ่มต้น (อย่างน้อย 10 ตัวอักษร พร้อมปุ่มแสดงรหัส) แล้วไปหน้าตั้งบทบาทของคนนั้น
  - หน้าแก้บทบาท `/app/settings/users/[id]`: เลือกบทบาทด้วยการ์ดเลือกขนาดใหญ่ (หลายบทบาทได้), ถ้าเลือกผู้อนุมัติต้องเลือกระดับ (จำนวนเต็ม ≥1), ปุ่ม "บันทึกบทบาท" เปิด `ConfirmDialog` ที่ระบุชื่อผู้ใช้และบทบาทใหม่ทั้งหมดและบังคับเหตุผล; ปุ่ม "ตั้งรหัสผ่านใหม่" (ConfirmDialog + เหตุผล)

- [ ] **Step 1: เทส**: `ConfirmDialog does not close when the backdrop is clicked`; `ConfirmDialog confirm is disabled until a reason is typed when requireReason`; `ConfirmDialog buttons have equal width and the cancel label is กลับไปแก้ไข by default`; `roleLabel and identityErrorMessage cover every Role and every IdentityErrorCode` (วนทุกค่า ตรวจไม่ว่างและไม่มีอังกฤษปน ยกเว้นคำว่า TOTP/passkey ถ้าจำเป็น); `each action returns ok false without touching the database when there is no session` (mock `requireActor` โยน `UNAUTHENTICATED` แล้วตรวจว่า `withTransaction` ไม่ถูกเรียก); `a maker calling assignRolesAction gets FORBIDDEN message`; `assignRolesAction passes the reason through to the audit log` (DB, `withRollback`); `a non system_admin sees the no-permission message instead of the user list`; `choosing approver without a tier blocks saving and shows the error under the tier field`; `saving roles opens the confirm dialog naming the user and every chosen role`
- [ ] **Step 2:** รันเทส Expected: FAIL
- [ ] **Step 3:** Implement; ห้ามส่งรหัสผ่านกลับไปยัง client และห้าม log
- [ ] **Step 4:** รัน `npx vitest run tests/ui tests/identity`, `npm run lint`, `npm run build` Expected: ผ่าน
- [ ] **Step 5: Commit** `feat(ui): user and role administration`

---

### Task 8: ตรวจรวมและตรวจบนอุปกรณ์จริง

**Files:** ไม่มีไฟล์ใหม่ (แก้ตามผลตรวจ)

- [ ] **Step 1:** `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` รายงานผลจริง (ตาม `verification-before-completion`) และตรวจ `git status` ว่าไม่มี `.env*` ถูก track
- [ ] **Step 2:** ขออนุญาตผู้ใช้ก่อน แล้วจึงสร้างผู้ดูแลระบบทดสอบด้วย `npm run admin:create` (ผู้ใช้กรอกรหัสผ่านเอง) และรัน `npm run dev` กับฐานท้องถิ่น เพราะขั้นนี้เขียนข้อมูลจริงลงฐาน
- [ ] **Step 3:** ตรวจในเบราว์เซอร์ (ใช้ `browser-use` ได้) ที่ความกว้าง 375, 768, 1024, 1440 และขนาดตัวอักษร ใหญ่มาก ตาม Pre-Delivery Checklist ใน `MASTER.md`: เข้าระบบด้วยรหัสผ่าน, ตั้ง TOTP, ออกแล้วเข้าด้วย TOTP, สร้างผู้ใช้ใหม่และตั้งบทบาท, ปล่อยทิ้ง 13 นาทีเห็นคำเตือน; บันทึกผลเป็นรายการที่ผ่าน/ไม่ผ่านจริง ส่วน passkey จริงและการสัมผัสบนแท็บเล็ต/มือถือผู้ใช้ต้องลองเอง (เบราว์เซอร์อัตโนมัติจำลองไม่ได้ทั้งหมด)
- [ ] **Step 4:** ใช้ `code-review` (จุดตรึง = commit ก่อน Task 1 ของแผนนี้) แก้ประเด็นที่เกี่ยวข้อง แล้วใช้ `finishing-a-development-branch` และหยุดรอผู้ใช้

---

## ข้อที่ผู้ใช้ต้องยืนยันก่อนลงมือ

1. **UI stack:** เสนอ CSS Modules + CSS variables ตามโทเคนใน `MASTER.md` ไม่ใช้ Tailwind/shadcn (โทเคนกำหนดตายตัวแล้ว ลดแพ็กเกจ และคุมขนาดสัมผัสได้ตรง) เป็นข้อสมมติข้อ 4 ใน `phase-1-design.md`
2. **เวลา:** ออกจากระบบเมื่อไม่ใช้งาน 15 นาที (เตือนที่ 13) และอายุ session สูงสุด 8 ชั่วโมง `DOC.MD` ไม่ได้กำหนด
3. **รหัสผ่าน:** ขั้นต่ำ 10 ตัวอักษร; ผู้ดูแลระบบตั้งรหัสเริ่มต้นและตั้งใหม่ให้ได้ (ไม่มีอีเมลลืมรหัสผ่าน); ยังไม่บังคับเปลี่ยนรหัสตอนเข้าครั้งแรก
4. **ชื่อบทบาทบนหน้าจอ:** ผู้บันทึกรายการ / ผู้ตรวจสอบ / ผู้อนุมัติ / ผู้ดูแลการเงิน / กรรมการ / ผู้ดูแลระบบ (เสนอ ต้องตรงกับที่มูลนิธิเรียก)
5. **ข้อความหน้าแรก:** ใช้ข้อความชั่วคราว "มูลนิธิ" ให้ผู้ใช้ส่งชื่อและคำอธิบาย/ข้อมูลติดต่อที่จะใช้จริงภายหลัง
6. **ระดับผู้อนุมัติ** บนหน้าจอเป็นตัวเลข ≥1 ตาม `minTier` (ยังไม่ได้ยืนยันแนวคิดนี้ตั้งแต่แผนที่ 1)
7. **วิธีสร้างผู้ดูแลระบบคนแรก** ด้วยสคริปต์ `npm run admin:create` ที่ผู้ใช้รันเอง
8. **เวอร์ชันแพ็กเกจใหม่** (`lucide-react`, `@fontsource/noto-sans-thai`, `qrcode.react`, `jsdom`, Testing Library) จะตรึงเวอร์ชันตามที่ npm แก้ได้ ณ ตอนติดตั้งและทดสอบเอง
