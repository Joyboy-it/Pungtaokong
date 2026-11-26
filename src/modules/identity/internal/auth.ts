import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "@/lib/db";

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
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  account: { modelName: "authAccount" },
  advanced: {
    database: { generateId: () => crypto.randomUUID() },
  },
  plugins: [passkey({ rpID: new URL(baseURL).hostname, rpName: appName }), twoFactor({ issuer: appName })],
});
