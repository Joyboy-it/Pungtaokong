# Auth Event Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: ใช้ `/implement` (หนึ่งงานต่อหนึ่ง task) หรือ `/implement-spec` (หลาย task) ตาม `ai-workflow.mdc` และใช้ `tdd` ทุก task ขั้นตอนใช้ checkbox (`- [ ]`) ติดตามผล

**Goal:** บันทึกเหตุการณ์บัญชีที่ Better Auth ทำเองและยังไม่ลง audit log (เข้าสู่ระบบสำเร็จ, เปลี่ยนรหัสผ่านเอง, เปิด/ปิด TOTP, สร้างรหัสสำรองใหม่, เพิ่ม/ลบ passkey) ให้ครบตามข้อ "ทุกการดำเนินการต้องบันทึก" ใน `DOC.MD`

**Architecture:** ฟังก์ชันล้วน `describeAuthEvent` แปลง "path ของ Better Auth + ผลลัพธ์" เป็น `AuditEvent` หรือ `null`; `recordAuthEvent(tx, info)` เขียนผ่านโมดูล `audit`; `authAuditHook` เป็นตัวบางๆ ที่ผูกเข้ากับ `hooks.after` ของ `betterAuth` ใน `auth.ts` และเขียนใน transaction ของตัวเอง ความล้มเหลวของ audit ไม่บล็อกการเข้าระบบ (ดูข้อที่ต้องยืนยัน)

**Tech Stack:** Better Auth `createAuthMiddleware` (`better-auth/api`), Prisma, Vitest

**Spec:** `DOC.MD` หัวข้อ "ระบบ Audit Trail"; ข้อค้นพบจาก code review แผนที่ 2 (`docs/superpowers/plans/2026-11-26-phase-1-ui-shell.md`) ที่ผู้ใช้เลือกแยกเป็นแผนต่างหาก

## ขอบเขตและสิ่งที่ไม่ทำ

ทำเฉพาะเหตุการณ์สำเร็จ **ไม่บันทึกการเข้าสู่ระบบล้มเหลว** และไม่บันทึกออกจากระบบ (ดูข้อที่ต้องยืนยัน) ไม่มีหน้าจอดูประวัติ (อยู่ในแผนรายงาน/audit viewer) ไม่เปลี่ยนสคีมาฐานข้อมูล ไม่มี migration

## Global Constraints

- ห้ามใส่รหัสผ่าน รหัส TOTP รหัสสำรอง secret หรือ token ใน `before`/`after`/`reason` ของ audit ทุกกรณี บันทึกได้เฉพาะ: ผู้ใช้, วิธีเข้าสู่ระบบ (`password` | `passkey` | `totp` | `backup_code`), IP และ user agent จาก session ที่ Better Auth บันทึกไว้
- `actorId` และ `entityId` เป็น user id (UUID) ของเจ้าของบัญชีที่ทำรายการเอง; `entityType` = `"user"`
- ชื่อ action เป็นภาษาอังกฤษ snake_case ตามที่มีอยู่ (`create`, `reset_password`, `bootstrap_admin`)
- audit log append-only: เทสต้องใช้ `withRollback` หรือ mock `withTransaction` แบบ rollback ห้ามทิ้งแถวไว้ในฐานข้อมูล
- กฎโปรเจกต์เดิม: ห้ามอ่าน/แสดง `.env*`, ห้ามแก้ migration เดิม, ล็อก error ด้วย `error.name` เท่านั้น

## โมดูลกลางที่แผนนี้แตะ (ตาม `ai-workflow.mdc` ต้องระบุก่อนลงมือ)

- `identity` (auth): แก้ `src/modules/identity/internal/auth.ts` เพิ่ม `hooks.after` และเพิ่มไฟล์ `auth-audit.ts`
- `audit`: เรียกใช้ `record` เท่านั้น ไม่แก้

## Review Focus

1. เข้าสู่ระบบด้วยรหัสผ่านของบัญชีที่เปิด TOTP แล้ว ต้องไม่เกิดเหตุการณ์ `sign_in` ตอนผ่านขั้นรหัสผ่าน (ยังไม่มี session) แต่เกิดครั้งเดียวตอนผ่านขั้น TOTP/รหัสสำรอง (Task 1)
2. `verify-totp` ตอนตั้งค่า (มี session อยู่แล้ว) ต้องเป็น `two_factor_enable` ไม่ใช่ `sign_in` (Task 1)
3. เรียก endpoint เหล่านี้แล้วล้มเหลว (รหัสผ่านเดิมผิด รหัส TOTP ผิด) ต้องไม่เกิดเหตุการณ์ (Task 1)
4. audit เขียนไม่สำเร็จ (เช่น ฐานข้อมูลช้า/ผิดพลาด) ต้องไม่ทำให้ผู้ใช้เข้าสู่ระบบไม่ได้ และต้องมี log ชื่อ error (Task 2)
5. ไม่มีข้อมูลลับใน `before`/`after` ของทุก action (Task 1)

---

## โครงสร้างไฟล์

```
src/modules/identity/internal/auth-audit.ts   (ใหม่: describeAuthEvent, recordAuthEvent, authAuditHook)
src/modules/identity/internal/auth.ts         (แก้: hooks.after)
tests/identity/auth-audit.test.ts             (ใหม่)
```

## Task 1: แปลงเหตุการณ์ Better Auth เป็น audit

**Files:**
- Create: `src/modules/identity/internal/auth-audit.ts`
- Test: `tests/identity/auth-audit.test.ts`

**Interfaces:**
- Produces:
  - `type AuthRequestInfo = { path: string; userId: string | null; pendingTwoFactor: boolean; succeeded: boolean; newSession: boolean; ip?: string; userAgent?: string }`
  - `describeAuthEvent(info: AuthRequestInfo): AuditEvent | null`
  - `recordAuthEvent(tx: Tx, info: AuthRequestInfo): Promise<{ id: string } | null>`
- ตารางแปลง (เมื่อ `succeeded` และ `userId` ไม่ใช่ null เท่านั้น):

| path | เงื่อนไขเพิ่ม | action | after |
|---|---|---|---|
| `/sign-in/email` | `newSession` | `sign_in` | `{ method: "password" }` |
| `/passkey/verify-authentication` | `newSession` | `sign_in` | `{ method: "passkey" }` |
| `/two-factor/verify-totp` | `pendingTwoFactor && newSession` | `sign_in` | `{ method: "totp" }` |
| `/two-factor/verify-totp` | `!pendingTwoFactor && newSession` | `two_factor_enable` | ไม่มี |
| `/two-factor/verify-backup-code` | `newSession` | `sign_in` | `{ method: "backup_code" }` |
| `/change-password` | | `change_password` | ไม่มี |
| `/two-factor/disable` | | `two_factor_disable` | ไม่มี |
| `/two-factor/generate-backup-codes` | | `backup_codes_regenerate` | ไม่มี |
| `/passkey/verify-registration` | | `passkey_add` | ไม่มี |
| `/passkey/delete-passkey` | | `passkey_remove` | ไม่มี |

path อื่นทั้งหมดคืน `null`

ที่มาของเงื่อนไข (อ่านจากซอร์ส Better Auth 1.7.28): `verify-totp` ไม่ใช้ session middleware จึงไม่มี `ctx.context.session`; ตอนเข้าสู่ระบบคำขอมีคุกกี้ challenge ของ two-factor (`pendingTwoFactor`) ส่วนตอนตั้งค่าไม่มี และ `newSession` เกิดเฉพาะครั้งแรกที่ยืนยันสำเร็จ (สลับ `twoFactorEnabled` เป็น true และออก session ใหม่) การยืนยันซ้ำของผู้ที่เปิดอยู่แล้วไม่เกิด `newSession` จึงไม่ถูกบันทึกเป็น `two_factor_enable`

- [ ] **Step 1: เขียนเทสล้มเหลว** (`tests/identity/auth-audit.test.ts`): ชื่อเทสและ assertion ตามตาราง — (a) ทุกแถวของตารางคืน action/after ตามนั้น พร้อม `actorId === entityId === userId`, `entityType === "user"`, ส่ง `ip`/`userAgent` ต่อ; (b) `/sign-in/email` ที่ `newSession: false` (บัญชีเปิด TOTP รอขั้นสอง) คืน `null`; (c) `succeeded: false` คืน `null` ทุก path; (d) `userId: null` คืน `null`; (e) path ที่ไม่รู้จัก (เช่น `/sign-out`, `/get-session`) คืน `null`; (f) `JSON.stringify(event)` ของทุกแถวไม่มีคำว่า `password`, `secret`, `token`, `code` ใน key ของ `before`/`after` ยกเว้น `method`; (g) `recordAuthEvent` ภายใน `withRollback` เขียนแถวลง `audit_log` หนึ่งแถว และเมื่อ describe คืน `null` ไม่เขียนอะไร (คืน `null`)
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/identity/auth-audit.test.ts` คาดว่า FAIL (ไม่พบโมดูล)
- [ ] **Step 3: เขียน `describeAuthEvent` และ `recordAuthEvent`** ตามตาราง (ใช้ `record` จาก `@/modules/audit`)
- [ ] **Step 4: รันเทสให้ผ่าน** — คำสั่งเดิม คาดว่า PASS
- [ ] **Step 5: Commit** — `feat(identity): แปลงเหตุการณ์บัญชีของ Better Auth เป็น audit`

## Task 2: ผูกเข้ากับ Better Auth

**Files:**
- Modify: `src/modules/identity/internal/auth-audit.ts` (เพิ่ม `authAuditHook`)
- Modify: `src/modules/identity/internal/auth.ts` (เพิ่ม `hooks: { after: authAuditHook }`)
- Test: `tests/identity/auth-audit.test.ts` (เพิ่ม)

**Interfaces:**
- Consumes: `describeAuthEvent`, `recordAuthEvent`, `withTransaction` จาก `@/lib/db`
- Produces: `authAuditHook` = `createAuthMiddleware(async (ctx) => void)` สร้าง `AuthRequestInfo` จาก `ctx.path`, `ctx.context.newSession` (user id, `session.ipAddress`, `session.userAgent`), `ctx.context.session` (ใช้หา user id/ip/ua เมื่อไม่มี `newSession`), คุกกี้ challenge two-factor ในคำขอ (`ctx.context.createAuthCookie("two_factor").name` อยู่ใน header `cookie` = `pendingTwoFactor`), และผลลัพธ์ (`ctx.context.returned` ไม่ใช่ `APIError` = `succeeded`) ถ้า `userId` ไม่มีใน `newSession` ให้ใช้ user id จาก session เดิม

- [ ] **Step 1: เขียนเทสล้มเหลว**: mock `@/lib/db` ให้ `withTransaction` รันใน transaction ที่ rollback (แบบเดียวกับ `tests/ui/users-actions.test.ts`) เรียก handler ด้วย ctx จำลอง — (a) เหตุการณ์สำเร็จเขียน audit หนึ่งแถว (b) เมื่อ `record` โยน error handler ไม่โยนต่อ และ `console.error` ถูกเรียกด้วยข้อความที่มีเฉพาะ `error.name` (c) ctx ที่ `returned` เป็น `APIError` ไม่เขียนอะไร
- [ ] **Step 2: รันให้เห็นว่าล้ม** — `npx vitest run tests/identity/auth-audit.test.ts` คาดว่า FAIL
- [x] **Step 3: เขียน `handleAuthAudit` + `authAuditPlugin`** (ผลจริง: ต้องผูกเป็น plugin ตัวสุดท้ายใน `plugins` ไม่ใช่ `hooks.after` ของ `betterAuth` เพราะ hooks ของผู้ใช้ทำงานก่อน plugin two-factor ซึ่งเป็นตัวลบ `newSession` ตอนรอ TOTP — พบจากการตรวจจริงใน Task 3 ครั้งแรกที่บันทึก `sign_in` ผิดตั้งแต่ขั้นรหัสผ่าน แล้วแก้พร้อมเทสกันเรียงลำดับ plugin); ใช้ `createAuthMiddleware` จาก `better-auth/api` ตรวจ API จริงจาก `node_modules/better-auth` ก่อน (field ของ `ctx.context.newSession`/`returned` อาจต่างจากที่เขียนไว้ในแผน ให้ปรับ mapping ใน Task 1 ตามจริงแล้วแจ้งผู้ใช้ ห้ามเดา)
- [ ] **Step 4: รันเทสทั้งชุด** — `npm test` คาดว่าผ่านทั้งหมด; `npm run lint` และ `npx tsc --noEmit` ไม่มี error
- [ ] **Step 5: Commit** — `feat(identity): ผูก audit เหตุการณ์บัญชีเข้ากับ Better Auth`

## Task 3: ตรวจกับการใช้งานจริง

**Files:** ไม่แก้โค้ด (ถ้าพบว่า field ของ ctx ไม่ตรง ให้กลับไปแก้ Task 1–2 ก่อน)

- [ ] **Step 1: รัน dev server** (ใช้ตัวที่ผู้ใช้เปิดไว้ที่ `http://localhost:3000`) แล้วใช้บัญชีทดสอบ `qa-admin@test.invalid` ทำตามลำดับ: เข้าสู่ระบบด้วยรหัสผ่าน + TOTP → ออก → เข้าด้วยรหัสสำรอง → เปลี่ยนรหัสผ่านเอง (รหัสเดิมผิดหนึ่งครั้งก่อน) → ปิดแล้วเปิด TOTP ใหม่
- [ ] **Step 2: อ่านแถวล่าสุดของ `audit_log` แบบอ่านอย่างเดียว** (สคริปต์ชั่วคราวใน `scripts/` ที่ลบทิ้งหลังใช้ ห้าม commit) คาดว่าเห็นเรียงตามลำดับ: `sign_in{totp}`, `sign_in{backup_code}`, `change_password` (หนึ่งแถว ไม่มีแถวของครั้งที่ผิด), `two_factor_disable`, `two_factor_enable` และไม่มีแถว `sign_in` ตอนผ่านขั้นรหัสผ่านอย่างเดียว
- [ ] **Step 3: รายงานผลจริงรายข้อให้ผู้ใช้** (ผ่าน/ไม่ผ่าน) passkey ผู้ใช้ทดสอบเอง (`passkey_add`/`sign_in{passkey}` ตรวจด้วยเครื่องจริงเท่านั้น)

## ข้อที่ต้องยืนยัน (มีค่าเริ่มต้นที่แนะนำ)

1. **ล้มเหลวของ audit ไม่บล็อกการเข้าระบบ** (แนะนำ): ล็อกชื่อ error แล้วปล่อยผ่าน เหตุผล: ฐานข้อมูลเดียวกับที่ใช้เข้าระบบ ถ้าเขียน audit ไม่ได้ส่วนใหญ่เข้าระบบไม่ได้อยู่แล้ว และไม่ควรล็อกผู้ดูแลออกเพราะตาราง audit ผิดพลาด ทางเลือก: บล็อก (ปลอดภัยกว่าด้านการตรวจสอบ แต่เสี่ยงผู้ดูแลเข้าไม่ได้)
2. **ไม่บันทึกเข้าสู่ระบบล้มเหลวและออกจากระบบ** (แนะนำ): ล้มเหลวมีผู้ไม่หวังดีทำได้ไม่จำกัดและจะท่วมตาราง append-only; ถ้าต้องการตรวจจับเดารหัสผ่าน ควรทำเป็น rate limit แยก ทางเลือก: บันทึกล้มเหลวเฉพาะบัญชีที่มีอยู่จริง
3. **IP/อุปกรณ์** ใช้ค่าที่ Better Auth เก็บใน session; หลังตั้งระบบหลัง proxy ต้องกำหนด `advanced.ipAddress.ipAddressHeaders` ตอน deploy (ยังไม่ทำตอนนี้)
