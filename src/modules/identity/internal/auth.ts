import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { username } from "better-auth/plugins/username";
import { prisma } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { authAuditPlugin } from "./auth-audit";

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const appName = "Pungtaokong";

/** วิธีเข้าสู่ระบบ: ชื่อผู้ใช้หรืออีเมล กับรหัสผ่าน */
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
  plugins: [username({ displayUsername: false, minUsernameLength: 3, maxUsernameLength: 30 }), authAuditPlugin],
});
