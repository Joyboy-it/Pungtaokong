---
name: LINE login plan
overview: เพิ่มการเข้าสู่ระบบด้วย LINE Login คู่กับชื่อผู้ใช้และรหัสผ่านในโมดูล identity เดิม โดยไม่เปิดสมัครเอง และยังไม่รัน migration จนกว่าจะสั่ง
todos:
  - id: record-decisions
    content: บันทึก GLOSSARY, ADR 0017, MASTER และไฟล์แผน
    status: in_progress
  - id: line-policy
    content: เขียน prepareLineLink, consumeLineLinkGrant, unlinkLine พร้อมเทส
    status: pending
  - id: unique-migration
    content: เพิ่ม unique ใน schema และ SQL migration โดยยังไม่รัน
    status: pending
  - id: better-auth
    content: ต่อ genericOAuth, ปลด token, บันทึก sign_in วิธี line
    status: pending
  - id: login-ui
    content: ปุ่ม LINE บนหน้าเข้าสู่ระบบพร้อมรหัสผ่าน
    status: pending
  - id: security-link
    content: การ์ดผูก LINE บนหน้าบัญชีหลังยืนยันรหัสผ่าน
    status: pending
  - id: admin-unlink
    content: สถานะและปุ่มปลดในหน้าผู้ใช้ของผู้ดูแล
    status: pending
  - id: verify
    content: lint, เทส, และตรวจหน้าจอในเบราว์เซอร์
    status: pending
isProject: false
---

# LINE Login ข้างรหัสผ่าน Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: ใช้ `/implement` ตาม `ai-workflow.mdc` และใช้ `tdd` ทุก task ที่มีเทส ขั้นตอนใช้ checkbox (`- [ ]`) ติดตามผล ไม่ใช้ worktree แยก

**Goal:** เจ้าหน้าที่ที่ผู้ดูแลสร้างไว้แล้วเข้าได้จากปุ่ม LINE บน `/login` และยังเข้าด้วยชื่อผู้ใช้หรืออีเมลคู่รหัสผ่านได้เต็มสิทธิ์ การผูก LINE ทำเองหลังยืนยันรหัสผ่าน การปลดทำได้เฉพาะผู้ดูแลระบบ

**Architecture:** กฎอยู่ที่ `identity` (ตรวจรหัสผ่าน ใบอนุญาตอายุสั้น ปลด บันทึกตรวจสอบ) Better Auth 1.7.28 `genericOAuth` เป็นตัวพาไปหน้า LINE และรับกลับที่ `/api/auth/callback/line` ไม่สร้างผู้ใช้ใหม่และไม่เขียนทับชื่อ อีเมล หรือชื่อผู้ใช้

**Tech Stack:** Better Auth `genericOAuth` (`better-auth/plugins`), `signIn.social` / `linkSocial`, Prisma, Vitest

**Spec:** ข้อตกลงในแชทนี้ (ไม่มีไฟล์สเปกแยก) สรุปอยู่ใน ADR ที่ Task 1 จะเขียน

## Global Constraints

- เข้าด้วย LINE ได้เฉพาะผู้ใช้ที่มีแถว `auth_accounts.provider_id = 'line'` อยู่แล้ว `disableSignUp: true` ไม่สร้าง `users` ใหม่
- หนึ่ง LINE user id ต่อหนึ่งผู้ใช้ และหนึ่งผู้ใช้มีแถว LINE ได้แถวเดียว
- จับคู่ด้วย LINE user id (`sub`) เท่านั้น scope คือ `openid` ชื่อ รูป และอีเมลจาก LINE ไม่เขียนทับข้อมูลผู้ใช้
- ผูกได้เมื่อเข้าสู่ระบบอยู่แล้ว และรหัสผ่านปัจจุบันถูก ใบอนุญาตอยู่ได้ 5 นาที ใช้ครั้งเดียว การเรียก `linkSocial` โดยไม่มีใบอนุญาตต้องไม่สร้างแถว
- ปลดได้เฉพาะ actor ที่ `can(actor, "users.manage")` ต้องมีเหตุผลที่ไม่ว่าง ลง audit `unlink_line` และ `session.deleteMany` ของผู้ใช้นั้น รหัสผ่านยังอยู่
- รีเซ็ตรหัสผ่านและเปลี่ยนรหัสผ่านเองไม่ลบแถว LINE
- หน้าจอแสดงแค่ "ผูก LINE แล้ว" หรือ "ยังไม่ได้ผูก LINE" ไม่แสดง LINE user id บันทึกตรวจสอบของการผูกและการปลดเก็บ id นั้นใน `before`/`after` การเข้าสู่ระบบเก็บแค่ `{ method: "line" }`
- ไม่เก็บ access token, refresh token, id token ของ LINE ลง `auth_accounts` หลังสร้างหรืออัปเดตแถว
- รหัสผ่านผิดบน `/login` ยังใช้ข้อความเดิม "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง" ไม่บอกว่ามีบัญชีหรือไม่
- ปุ่ม LINE สูงอย่างน้อย 56px บนโทรศัพท์ ตาม `design-system/pungtaokong/MASTER.md` มีคำกริยาและไอคอน ช่องรหัสผ่านยังวางได้และมีปุ่มแสดงหรือซ่อน
- ค่าลับชื่อ `LINE_LOGIN_CHANNEL_ID` และ `LINE_LOGIN_CHANNEL_SECRET` ห้ามอ่านไปแสดงและห้าม commit ถ้าค่าใดว่าง แอปต้องยังเข้าด้วยรหัสผ่านได้
- callback ที่ลงทะเบียนใน LINE Login คือ `{BETTER_AUTH_URL}/api/auth/callback/line`
- ห้ามแก้ไฟล์ migration เดิม ไฟล์ใหม่คือ `prisma/migrations/20261208150000_line_account_unique/migration.sql` ห้ามรันกับฐานข้อมูลจนกว่าผู้ใช้สั่ง
- ห้าม commit จนกว่าผู้ใช้สั่ง
- โมดูลกลางที่แตะ: `identity` (users, auth) เรียก `record` ของ `audit` เท่านั้น ไม่แก้โมดูลบัญชี

## Review Focus

1. เรียก `linkSocial` โดยไม่ได้ผ่าน `prepareLineLink` ต้องไม่เกิดแถว LINE (Task 4 เทส `consumeLineLinkGrant` ปฏิเสธเมื่อไม่มีใบอนุญาต)
2. อีเมลสังเคราะห์ `${sub}@line.invalid` และชื่อจาก LINE ต้องไม่ถูกเขียนลง `users` (Task 4 เทส `lineProviderConfig`)
3. `resetPassword` ต้องไม่ลบแถว LINE (Task 2)
4. หน้าผู้ใช้และหน้าบัญชีต้องไม่มี LINE user id ในข้อความที่เรนเดอร์ (Task 6 และ Task 7)
5. กด LINE ที่ยังไม่ผูกต้องไม่สร้างผู้ใช้ และต้องขึ้นข้อความให้ไปเข้าด้วยรหัสผ่าน ไม่ใช้ข้อความรหัสผ่านผิด (Task 5)

## โครงสร้างไฟล์

- แก้ [GLOSSARY.md](GLOSSARY.md), [design-system/pungtaokong/MASTER.md](design-system/pungtaokong/MASTER.md)
- สร้าง [docs/adr/0017-line-login-beside-password.md](docs/adr/0017-line-login-beside-password.md) และ [docs/superpowers/plans/2026-12-08-line-login.md](docs/superpowers/plans/2026-12-08-line-login.md)
- สร้าง [src/modules/identity/internal/line.ts](src/modules/identity/internal/line.ts)
- แก้ [src/modules/identity/internal/errors.ts](src/modules/identity/internal/errors.ts), [src/modules/identity/internal/users.ts](src/modules/identity/internal/users.ts), [src/modules/identity/index.ts](src/modules/identity/index.ts), [src/modules/identity/internal/auth.ts](src/modules/identity/internal/auth.ts), [src/modules/identity/internal/auth-audit.ts](src/modules/identity/internal/auth-audit.ts)
- แก้ [prisma/schema.prisma](prisma/schema.prisma) โมเดล `AuthAccount` และสร้าง migration ตามชื่อด้านบน
- แก้หน้า [src/app/(public)/login/LoginForm.tsx](src/app/(public)/login/LoginForm.tsx), [src/app/(public)/login/page.tsx](src/app/(public)/login/page.tsx), [src/app/(public)/login/messages.ts](src/app/(public)/login/messages.ts), [src/i18n/messages.ts](src/i18n/messages.ts)
- แก้ [src/app/(app)/app/account/security/SecurityPanel.tsx](src/app/(app)/app/account/security/SecurityPanel.tsx) และเพิ่ม server action คู่กัน
- แก้ [src/app/(app)/app/(guarded)/settings/users/page.tsx](src/app/(app)/app/(guarded)/settings/users/page.tsx), [src/app/(app)/app/(guarded)/settings/users/[id]/page.tsx](src/app/(app)/app/(guarded)/settings/users/[id]/page.tsx), [src/app/(app)/app/(guarded)/settings/users/[id]/RoleEditor.tsx](src/app/(app)/app/(guarded)/settings/users/[id]/RoleEditor.tsx), [src/app/(app)/app/(guarded)/settings/users/actions.ts](src/app/(app)/app/(guarded)/settings/users/actions.ts)

### Task 1: บันทึกข้อตกลง

**Files:**
- Modify: `GLOSSARY.md` ใต้ **ชื่อผู้ใช้**
- Create: `docs/adr/0017-line-login-beside-password.md`
- Modify: `design-system/pungtaokong/MASTER.md` หัว Sign-in
- Create: `docs/superpowers/plans/2026-12-08-line-login.md` คัดลอกแผนนี้

- [ ] **Step 1:** เพิ่มศัพท์ **การผูก LINE** ตามแบบใน GLOSSARY: ความสัมพันธ์หนึ่งต่อหนึ่งระหว่างผู้ใช้กับ LINE user id ที่คนนั้นยืนยันเอง ใช้เข้าสู่ระบบได้คู่กับชื่อผู้ใช้และรหัสผ่าน `_Avoid_`: LINE OA, อีเมล, ชื่อที่แสดงใน LINE
- [ ] **Step 2:** เขียน ADR สั้น สถานะ `accepted` ใจความว่าคงรหัสผ่านไว้เพราะมูลนิธิเป็นเจ้าของช่องทางนี้และยังไม่มีปุ่มปิดบัญชี การเข้าด้วย LINE อย่างเดียวทำให้โทรศัพท์หายหรือ LINE ล่มแล้วทำงานต่อไม่ได้ ผลที่ตามมาคือรีเซ็ตรหัสผ่านไม่ปลด LINE และการพ้นสภาพต้องทำทั้งสองอย่าง
- [ ] **Step 3:** ใน MASTER ส่วน Sign-in เติมปุ่ม "เข้าด้วย LINE" ไว้เหนือฟอร์มรหัสผ่าน และข้อยกเว้นเดียว: LINE ที่ยังไม่ถูกผูกขึ้นข้อความให้ไปเข้าด้วยรหัสผ่านแล้วผูกที่หน้าบัญชี ข้อความรหัสผ่านผิดยังเป็นข้อความกลางแบบเดิม
- [ ] **Step 4:** ตรวจด้วยตาว่าทั้งสามไฟล์มีประโยคข้างต้น และแผนอยู่ใน `docs/superpowers/plans/`

### Task 2: กฎการผูกและการปลด

**Files:**
- Modify: `src/modules/identity/internal/errors.ts`
- Create: `src/modules/identity/internal/line.ts`
- Modify: `src/modules/identity/internal/users.ts`, `src/modules/identity/index.ts`
- Test: `tests/identity/line.test.ts`, `tests/identity/users.test.ts`

**Interfaces:**
- Produces:
  - `LINE_PROVIDER_ID = "line"`
  - `lineLinked(tx: Tx, userId: string): Promise<boolean>`
  - `prepareLineLink(tx: Tx, userId: string, password: string): Promise<void>`
  - `consumeLineLinkGrant(tx: Tx, userId: string): Promise<void>`
  - `unlinkLine(tx: Tx, by: Actor, userId: string, reason: string): Promise<void>`
  - `UserSummary.lineLinked: boolean` จาก `listUsers`
  - รหัส `WRONG_PASSWORD`, `LINE_ALREADY_LINKED`, `LINE_NOT_LINKED`, `LINE_LINK_EXPIRED`
- Consumes: `verifyPassword` จาก `better-auth/crypto`, `can`, `record`, ตาราง `verifications`

- [ ] **Step 1: เขียนเทสที่ล้ม** ใน `tests/identity/line.test.ts` ด้วย `withRollback`
  - รหัสผ่านถูกและยังไม่มีแถว LINE: `prepareLineLink` สำเร็จ และมีแถว `verifications` ที่ `identifier` เป็น `line-link:${userId}` อายุไม่เกิน 5 นาที
  - รหัสผ่านผิดหรือไม่มีแถว credential: `WRONG_PASSWORD` และไม่มีแถวใบอนุญาต
  - มีแถว LINE อยู่แล้ว: `LINE_ALREADY_LINKED` และใบอนุญาตเดิมไม่ถูกสร้างใหม่
  - `consumeLineLinkGrant` ใช้ได้ครั้งเดียว ครั้งที่สองเป็น `LINE_LINK_EXPIRED` แถวที่ `expiresAt` ผ่านไปแล้วก็เป็นรหัสเดียวกัน
  - `unlinkLine` โดย maker เป็น `FORBIDDEN` เหตุผลว่างเป็น `REASON_REQUIRED` ผู้ใช้ไม่มีเป็น `USER_NOT_FOUND` ยังไม่ผูกเป็น `LINE_NOT_LINKED`
  - ผู้ดูแลปลดสำเร็จ: แถว LINE หาย แถว credential ยังอยู่ เซสชันของคนนั้นหาย audit `unlink_line` มี `before.lineUserId` เป็น account id และ `reason` ตามที่ส่ง `JSON.stringify` ของ audit ไม่มี `accessToken` `refreshToken` `idToken` `password`
  - `lineLinked` เป็น true เฉพาะเมื่อมี `providerId: "line"`
- [ ] **Step 2:** ใน `tests/identity/users.test.ts` เพิ่มเทสว่าหลัง `createUser` แล้วแทรกแถว LINE เอง `resetPassword` เปลี่ยนแฮช credential และลบเซสชัน แต่แถว LINE ยังอยู่ และ `listUsers` คืน `lineLinked: true` โดยไม่มีฟิลด์เลข LINE
- [ ] **Step 3:** รัน `npx vitest run tests/identity/line.test.ts tests/identity/users.test.ts` คาดว่า FAIL เพราะยังไม่มีฟังก์ชัน
- [ ] **Step 4:** เขียนฟังก์ชันตามลายเซ็นด้านบน ใบอนุญาตเขียนลง `verifications` (`identifier`, `value` เป็น UUID, `expiresAt`) โดยลบใบเก่าของผู้ใช้นั้นก่อน `prepareLineLink` ใช้ `verifyPassword` กับแถว `providerId: "credential"`
- [ ] **Step 5:** รันคำสั่งเดิม คาดว่า PASS ถ้ารันกับฐานเทสไม่ได้ให้หยุดแล้วรายงาน ห้ามอ้างว่าผ่าน

### Task 3: unique ในฐานข้อมูล

**Files:**
- Modify: `prisma/schema.prisma` โมเดล `AuthAccount`
- Create: `prisma/migrations/20261208150000_line_account_unique/migration.sql`

- [ ] **Step 1:** เติม `@@unique([providerId, accountId])` ใน schema
- [ ] **Step 2:** เขียน SQL มือ สองดัชนีนี้เท่านั้น ไม่ลบข้อมูล

```sql
CREATE UNIQUE INDEX "auth_accounts_provider_account_key" ON "auth_accounts" ("provider_id", "account_id");
CREATE UNIQUE INDEX "auth_accounts_one_line_per_user" ON "auth_accounts" ("user_id") WHERE "provider_id" = 'line';
```

- [ ] **Step 3:** ห้ามรัน `prisma migrate` ตรวจว่าไฟล์ใหม่ไม่ทับ migration เดิม ถ้าในฐานมีคู่ `(provider_id, account_id)` ซ้ำ ดัชนีแรกจะสร้างไม่ผ่าน ต้องให้ผู้ใช้ตัดสินก่อน ไม่มีสคริปต์ลบแถวในแผนนี้

### Task 4: ต่อ Better Auth และบันทึกการเข้า

**Files:**
- Modify: `src/modules/identity/internal/auth.ts`, `src/modules/identity/internal/auth-audit.ts`
- Test: `tests/identity/line-provider.test.ts`, `tests/identity/auth-audit.test.ts`

**Interfaces:**
- Consumes: `consumeLineLinkGrant`, `LINE_PROVIDER_ID`, `record`
- Produces: `lineProviderConfig(env: { channelId: string; channelSecret: string; baseURL: string })` คืนค่า config ของ generic OAuth หรือ `null` เมื่อ channel id หรือ secret ว่าง `auth` ใน `auth.ts` เรียกตัวนี้ `describeAuthEvent` รู้จัก path `/callback/line`

- [ ] **Step 1: เทสที่ล้ม**
  - `lineProviderConfig` เมื่อค่าลับว่างคืน `null`
  - เมื่อมีค่า: `providerId` เป็น `"line"`, `discoveryUrl` เป็น `https://access.line.me/.well-known/openid-configuration`, `scopes` เป็น `["openid"]`, `disableSignUp` เป็น true, `overrideUserInfo` เป็น false, `pkce` เป็น true, `requireIdTokenVerification` เป็น true
  - `getUserInfo` จาก id token ที่ claims มี `sub` คืน `id` เป็น sub นั้น และอีเมลเป็น `${sub}@line.invalid` ที่ `emailVerified` เป็น false
  - `mapProfileToUser` คืนอ็อบเจกต์ว่าง
  - ฟังก์ชัน `stripLineTokens(account)` เมื่อ `providerId` เป็น `line` คืน account ที่ `accessToken`, `refreshToken`, `idToken` เป็น null ค่าอื่นคงเดิม provider อื่นไม่ถูกแก้
  - `describeAuthEvent` path `/callback/line` พร้อม `newSession` และ `succeeded` ได้ `sign_in` / `{ method: "line" }` ไม่มี line user id ใน event เมื่อ `succeeded` เป็น false หรือ `newSession` เป็น false ได้ `null`
  - เทสของ `consumeLineLinkGrant` จาก Task 2 คือตัวล็อกว่าไม่มีใบอนุญาตแล้วสร้างแถวไม่ได้ hook ใน `auth.ts` ต้องเรียกมันใน `databaseHooks.account.create.before` เฉพาะ `providerId === "line"` และเรียก `stripLineTokens` ทั้งตอน create และ update ของแถว LINE
- [ ] **Step 2:** รัน `npx vitest run tests/identity/line-provider.test.ts tests/identity/auth-audit.test.ts` คาดว่า FAIL
- [ ] **Step 3:** ลง `genericOAuth` จาก `better-auth/plugins` เมื่อ config ไม่เป็น null ตั้ง `account.accountLinking.disableImplicitLinking: true` อย่าใส่ `genericOAuthClient` ใน client (Better Auth 1.7 ใช้ `signIn.social` / `linkSocial`) หลังสร้างแถว LINE ให้ `record` action `link_line` ด้วย `after: { lineUserId: accountId }` โดยไม่มี token ถ้า `consumeLineLinkGrant` ล้ม ให้ throw ต่อเพื่อไม่ให้แถวถูกสร้าง เปิดซอร์สที่ติดตั้งไว้ของ better-auth 1.7.28 ครั้งเดียวเพื่อยืนยันชื่อ hook และรหัส error ที่ redirect เมื่อสมัครถูกปิดหรือบัญชียังไม่ผูก แล้วตรึงรหัสนั้นใน Task 5
- [ ] **Step 4:** รันคำสั่งเดิม คาดว่า PASS

### Task 5: หน้าเข้าสู่ระบบ

**Files:**
- Modify: `src/app/(public)/login/LoginForm.tsx`, `page.tsx`, `messages.ts`, `src/i18n/messages.ts`, `src/lib/auth-client.ts` เฉพาะถ้าชนิดของ client ต้องรู้ provider (1.7 ไม่ต้องใส่ plugin เพิ่ม)
- Test: `tests/ui/login.test.tsx`

**Interfaces:**
- Consumes: `authClient.signIn.social({ provider: "line", callbackURL: "/app", errorCallbackURL: "/login" })`
- `LoginForm` รับ `lineLoginConfigured: boolean` และ `lineError: "unlinked" | "unavailable" | null`

- [ ] **Step 1: เทสที่ล้ม** ใน `tests/ui/login.test.tsx` เพิ่ม mock `signIn.social`
  - ปุ่มชื่อ "เข้าด้วย LINE" อยู่ก่อนช่องรหัสผ่านใน DOM และฟอร์มชื่อผู้ใช้ยังอยู่
  - กดปุ่มเมื่อ `lineLoginConfigured` เป็น true เรียก `signIn.social` ด้วย `provider: "line"`, `callbackURL: "/app"`, `errorCallbackURL: "/login"`
  - เมื่อ `lineLoginConfigured` เป็น false การกดไม่เรียก `signIn.social` และ alert เป็น "เข้าด้วย LINE ไม่ได้ในขณะนี้ กรุณาใช้ชื่อผู้ใช้และรหัสผ่าน"
  - `lineError="unlinked"` แสดง "LINE นี้ยังไม่ได้ผูกกับบัญชี กรุณาเข้าด้วยชื่อผู้ใช้และรหัสผ่าน แล้วไปผูกที่หน้าบัญชี" และเทสเดิมที่รหัสผ่านผิดยังได้ "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง"
  - คีย์ `login.line`, `login.lineUnlinked`, `login.lineUnavailable` มีในไทย อังกฤษ และจีน คำอังกฤษคือ "Sign in with LINE" คำจีนคือ "使用 LINE 登入"
- [ ] **Step 2:** รัน `npx vitest run tests/ui/login.test.tsx` คาดว่า FAIL
- [ ] **Step 3:** ปุ่มหลักเป็น `Button` พร้อมไอคอนที่มีใน lucide อยู่แล้ว (ไม่ใส่ไฟล์โลโก้ LINE) `page.tsx` ส่ง `lineLoginConfigured` จากการมีค่าทั้งสองตัวใน env โดยไม่พิมพ์ค่า และแปลง query `error` เป็น `unlinked` เฉพาะรหัสที่ Task 4 อ่านได้จากซอร์ส Better Auth รหัสอื่นของเส้นทาง LINE เป็น `unavailable`
- [ ] **Step 4:** รันเทสเดิม คาดว่า PASS

### Task 6: หน้าบัญชีผูก LINE

**Files:**
- Modify: `src/app/(app)/app/account/security/page.tsx`, `SecurityPanel.tsx`
- Create: `src/app/(app)/app/account/security/actions.ts`
- Test: `tests/ui/security-panel.test.tsx`

**Interfaces:**
- Consumes: `prepareLineLink`, `lineLinked`
- `prepareLineLinkAction(password: string): Promise<{ ok: true } | { ok: false; code: "WRONG_PASSWORD" | "LINE_ALREADY_LINKED" | "LINE_LINK_EXPIRED" | "UNAUTHENTICATED" }>`
- `SecurityPanel` รับ `lineLinked: boolean`

- [ ] **Step 1: เทสที่ล้ม** ส่ง `lineLinked={false}` ให้เรนเดอร์เดิมที่ยังคาดว่ามีการ์ดเปลี่ยนรหัสผ่าน
  - ยังไม่ผูก: มีช่องรหัสผ่านปัจจุบันกับปุ่ม "ผูก LINE" ไม่มีปุ่ม "ปลด LINE" และไม่มีสตริงที่เป็นเลขสมมติของ LINE
  - กดผูกโดย action สำเร็จ แล้วจึงเรียก `authClient.linkSocial({ provider: "line", callbackURL: "/app/account/security" })` รหัสผ่านถูกส่งเข้า action
  - action คืน `WRONG_PASSWORD`: แสดง "รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง" และไม่เรียก `linkSocial`
  - `lineLinked={true}`: ข้อความ "ผูก LINE แล้ว" และ "การเปลี่ยน LINE ให้ผู้ดูแลระบบทำให้" ไม่มีปุ่มผูกหรือปลด
- [ ] **Step 2:** รัน `npx vitest run tests/ui/security-panel.test.tsx` คาดว่า FAIL
- [ ] **Step 3:** `page.tsx` โหลด `lineLinked` ของผู้ใช้ในเซสชัน action เรียก `prepareLineLink` ใน `withTransaction` แล้วแมปรหัส `IdentityError` ช่องรหัสผ่านใช้ `autoComplete="current-password"` และปุ่มแสดงหรือซ่อนแบบการ์ดเปลี่ยนรหัสผ่าน
- [ ] **Step 4:** รันเทสเดิม คาดว่า PASS

### Task 7: ผู้ดูแลปลด LINE

**Files:**
- Modify: `src/app/(app)/app/(guarded)/settings/users/actions.ts`, `[id]/RoleEditor.tsx`, `[id]/page.tsx`, `page.tsx`
- Test: `tests/ui/users-pages.test.tsx`

**Interfaces:**
- Consumes: `unlinkLine`, `UserSummary.lineLinked`
- `unlinkLineAction({ userId, reason }): Promise<UserActionResult>` รูปแบบเดียวกับ `resetPasswordAction`

- [ ] **Step 1: เทสที่ล้ม** เติม `lineLinked` ใน fixture
  - `lineLinked: true`: มีปุ่ม "ปลด LINE" กดแล้วยังไม่เรียก action จนกว่าจะมีเหตุผล แล้วเรียก `{ userId, reason }` ข้อความบนการ์ดไม่มี `lineUserId` ที่ fixture แอบส่งมา (ทดสอบว่าเรนเดอร์ไม่รับฟิลด์นี้)
  - `lineLinked: false`: ข้อความ "ยังไม่ได้ผูก LINE" และไม่มีปุ่มปลด
  - หน้ารายการแสดงสถานะคู่กับชื่อผู้ใช้ ไม่แสดงเลข LINE
  - คำอธิบาย `PageHead` ของหน้ารายคนมีคำว่า LINE
- [ ] **Step 2:** รัน `npx vitest run tests/ui/users-pages.test.tsx` คาดว่า FAIL
- [ ] **Step 3:** การ์ดปลดอยู่หน้าผู้ใช้ใบเดียวกับการรีเซ็ตรหัสผ่าน ปุ่มใช้ variant destructive ของ `Button` หน้ารายการแสดงสถานะอย่างเดียว ไม่มีปุ่มปลด
- [ ] **Step 4:** รันเทสเดิม คาดว่า PASS

### Task 8: ตรวจรวม

- [ ] **Step 1:** `npm run lint` และ `npx tsc --noEmit` และ `npm test` เฉพาะเมื่อผู้ใช้สั่งให้ใช้ฐานเทส ห้ามรายงานว่าเทสฐานข้อมูลผ่านถ้าไม่ได้รัน เทส jsdom ของ login, security และ users รันได้โดยไม่ต้องมีฐาน
- [ ] **Step 2:** เปิดเบราว์เซอร์ตรวจ `/login` ที่ 375 และ 1440: ปุ่ม LINE อยู่บนฟอร์มรหัสผ่าน ปุ่มสูงพอดีบนโทรศัพท์ กดเข้าด้วยรหัสผ่านแล้วยังถึง `/app` ได้ ถ้าไม่มี Channel ของ LINE การกดปุ่ม LINE ต้องขึ้นข้อความว่าใช้ไม่ได้และฟอร์มรหัสผ่านยังใช้ได้
- [ ] **Step 3:** เข้า `/app/account/security` และหน้าผู้ใช้ ตรวจสถานะผูกหรือยังไม่ผูก และตรวจว่าไม่มีเลข LINE บนจอ การยินยอมจริงที่ LINE ทำได้เมื่อมี Channel ID กับ secret และลงทะเบียน callback แล้วเท่านั้น ถ้ายังไม่มีให้บอกตรง ๆ ว่าเส้นทาง OAuth ยังไม่ได้กดครบ
