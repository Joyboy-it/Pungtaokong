# เอาการยืนยันตัวตนสองชั้น (TOTP) ออกจากระบบ

สถานะ: **ทำแล้ว** (27 พ.ย. 2569) ผู้ใช้ติดที่หน้าความปลอดภัยจึงสั่งให้ลงมือ ยังไม่ได้ commit

## ที่มา

ผู้ใช้สั่งให้ลบการยืนยันตัวตนสองชั้นออกเพราะยุ่งยากเกินไป ข้อกำหนดตั้งต้น (`DOC.MD`) ไม่ได้กล่าวถึง 2FA การบังคับ TOTP กับ `approver`/`system_admin` เป็นการตัดสินใจออกแบบของเราเอง

คำตอบของผู้ใช้:
- ขอบเขต: เอาออกจากหน้าจอและโค้ดทั้งหมด (ปิด plugin, หน้าตั้งค่า, ช่องรหัสตอนล็อกอิน) แต่**คงตาราง/คอลัมน์ในฐานข้อมูลไว้** ไม่มี migration ใหม่
- Passkey (ลายนิ้วมือ/ใบหน้า): **คงไว้ตามเดิม**

## โมดูลกลางที่จะแตะ (ต้องอนุมัติตามกฎโปรเจกต์)

- `auth` / `identity`: `internal/auth.ts`, `server.ts`, `internal/permissions.ts`, `internal/errors.ts`, `internal/users.ts`, `index.ts`
- `audit` (เฉพาะส่วนจัดประเภทเหตุการณ์บัญชีใน `identity/internal/auth-audit.ts` ไม่แตะโมดูล `audit`)
- ไม่แตะ db, permissions ของ `record.*`, approval, ledger, migration

## ผลกระทบด้านความปลอดภัย (ผู้ใช้ต้องรับทราบ)

- `approver` และ `system_admin` จะเข้าระบบได้ด้วยรหัสผ่านหรือ passkey เท่านั้น ไม่มีชั้นที่สอง
- บัญชีที่เคยเปิด TOTP ไว้ จะ**ไม่ถูกถามรหัสอีก** เมื่อปิด plugin (ค่าในฐานข้อมูลยังอยู่แต่ไม่ถูกใช้)
- รหัสสำรองเดิมใช้ไม่ได้อีก
- ควรให้ passkey เป็นวิธีหลัก และตั้งรหัสผ่านยาวสำหรับบัญชีที่มีสิทธิ์สูง
- ถ้าภายหลังต้องการกลับมาใช้ ต้องทำใหม่ (ข้อมูลในตารางเดิมยังอยู่)

## ไฟล์ที่จะแก้และวิธีตรวจ

| # | ไฟล์ | การแก้ | วิธีตรวจ |
|---|------|--------|----------|
| 1 | `src/modules/identity/internal/auth.ts` | ลบ import และ `twoFactor(...)` ออกจาก `plugins`; แก้คอมเมนต์ให้ตรง | `npm test` (identity), `npm run build` |
| 2 | `src/modules/identity/server.ts` | `requireActor` ไม่ตรวจ 2FA อีก; ตัด `twoFactorEnabled` ออกจาก `SessionInfo`; `requireSession` ยังคงไว้ | `tests/identity/roles.test.ts` ปรับตามพฤติกรรมใหม่ |
| 3 | `src/modules/identity/internal/permissions.ts`, `index.ts` | ลบ `requiresTwoFactor` | `tests/identity/permissions.test.ts` ลบกลุ่มเทสนั้น |
| 4 | `src/modules/identity/internal/errors.ts` | ลบรหัส `TWO_FACTOR_REQUIRED` | `tsc` ผ่าน (ไม่มีที่ใช้เหลือ) |
| 5 | `src/modules/identity/internal/users.ts` | ตัด `twoFactorEnabled` ออกจากข้อมูลผู้ใช้ที่ส่งคืน | `tests/identity/users.test.ts` |
| 6 | `src/modules/identity/internal/auth-audit.ts` | ลบ path `/two-factor/*` และ `pendingTwoFactor`/cookie challenge; แก้คอมเมนต์ลำดับ plugin ให้ตรง | `tests/identity/auth-audit.test.ts`, `auth-audit-hook.test.ts` |
| 7 | `src/lib/auth-client.ts` | ลบ `twoFactorClient()` | build |
| 8 | `src/app/(public)/login/LoginForm.tsx` | ลบขั้น `code` (TOTP/รหัสสำรอง) และการตรวจ `twoFactorRedirect` | `tests/ui/login.test.tsx` |
| 9 | `src/app/(app)/app/account/security/SecurityPanel.tsx`, `page.tsx` | ลบ `TotpCard`, prop `twoFactorEnabled`, `reason`; คง `PasskeyCard` และ `PasswordCard`; หน้าไม่รับ `reason` อีก | `tests/ui/security-panel.test.tsx` |
| 10 | `src/app/(app)/app/guard.ts`, `(guarded)/settings/users/labels.ts`, `page.tsx` | ลบ redirect `?reason=2fa`, ข้อความ `TWO_FACTOR_REQUIRED`, ป้ายสถานะ 2FA ในรายชื่อผู้ใช้ | `guard.test.ts`, `users-labels.test.ts`, `users-pages.test.tsx` |
| 11 | `src/app/(app)/app/(guarded)/expenses/[id]/files/route.ts` | แก้ข้อความ 403 ที่พูดถึง 2FA | `expense-files-route.test.ts` |
| 12 | `design-system/pungtaokong/MASTER.md` บรรทัด 114 | ตัดส่วน TOTP ออกจากวิธีล็อกอินสำรอง | อ่านทวน |
| 13 | เทสที่อ้างถึงทั้งหมดใน `tests/` | ปรับ/ลบเทสที่ทดสอบพฤติกรรม 2FA; เพิ่มเทสว่า `approver`/`system_admin` เรียก `requireActor` ได้โดยไม่ต้องมี TOTP | `npm test` |

ไม่แก้: `prisma/schema.prisma` (`TwoFactor`, `twoFactorEnabled`), `prisma/migrations/*`, แผนเก่าใน `docs/superpowers/plans/`

## ตรวจก่อนจบงาน

- `npm run lint`, `npm run build`, `npm test` (เทสที่ใช้ฐานข้อมูลรันกับฐานทดสอบเท่านั้น)
- ค้นหาคำ `twoFactor|TOTP|TWO_FACTOR` ใน `src/` และ `tests/` ต้องไม่เหลือที่อ้างถึง (ยกเว้นที่ระบุว่าไม่แก้)
- ตรวจด้วยเบราว์เซอร์: ล็อกอินด้วยรหัสผ่านเข้า `/app` ได้ทันที, หน้า `/app/account/security` เหลือ passkey กับเปลี่ยนรหัสผ่าน

## ความเสี่ยงที่ต้องระวัง

- Better Auth อาจยังอ่านคอลัมน์ `two_factor_enabled` ของ user: ตรวจในขั้น build/เทสว่าไม่มี error เมื่อไม่มี plugin
- เหตุการณ์ audit เดิมที่ชื่อ `two_factor_*`, `sign_in` วิธี `totp`/`backup_code` ยังอยู่ในประวัติ ไม่ลบ ไม่แก้ (audit log ห้ามแก้ย้อนหลัง)
