import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { authAuditPlugin } from "./auth-audit";

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const appName = "Pungtaokong";

/**
 * วิธีเข้าสู่ระบบ: passkey เป็นวิธีหลัก รหัสผ่าน + TOTP เป็นทางสำรอง
 * Better Auth ไม่บันทึกวิธียืนยันตัวตนไว้ใน session จึงบังคับ 2FA ของ approver/system_admin
 * ด้วยการกำหนดให้ต้องเปิด TOTP (`twoFactorEnabled`) ดู requireActor
 */
export const auth = betterAuth({
  appName,
  baseURL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // ไม่เปิดให้สมัครเอง: ผู้ใช้ทุกคนถูกสร้างโดยผู้ดูแลระบบ (มูลนิธิมีเจ้าหน้าที่ไม่กี่คน)
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
  account: { modelName: "authAccount" },
  // เซสชันอยู่ได้สูงสุด 8 ชั่วโมง (ต่ออายุไม่เกินทุก 15 นาทีเมื่อมีการใช้งาน)
  session: { expiresIn: 8 * 60 * 60, updateAge: 15 * 60 },
  advanced: {
    database: { generateId: () => crypto.randomUUID() },
  },
  // authAuditPlugin ต้องอยู่ท้ายสุดเสมอ (ดูเหตุผลที่ auth-audit.ts)
  plugins: [passkey({ rpID: new URL(baseURL).hostname, rpName: appName }), twoFactor({ issuer: appName }), authAuditPlugin],
});
