// ส่วนที่ผูกกับ Better Auth และฐานข้อมูลโดยตรง (route handler, server action, เทส session)
import { prisma } from "@/lib/db";
import { auth } from "./internal/auth";
import { IdentityError } from "./internal/errors";
import { requiresTwoFactor } from "./internal/permissions";
import type { Actor } from "./internal/permissions";
import { resolveActor } from "./internal/roles";

export { auth };

export type SessionInfo = { actor: Actor; name: string; email: string; twoFactorEnabled: boolean };

/**
 * อ่าน session จาก headers แล้วคืนผู้ใช้กับบทบาท โดยไม่ตรวจ 2FA
 * ใช้กับหน้าที่ผู้ใช้ต้องเข้าได้ก่อนเปิด TOTP (เช่นหน้าตั้งค่าความปลอดภัย) โยน UNAUTHENTICATED เท่านั้น
 */
export async function requireSession(headers: Headers): Promise<SessionInfo> {
  const session = await auth.api.getSession({ headers });
  if (!session) {
    throw new IdentityError("UNAUTHENTICATED", "Sign-in required");
  }
  const actor = await prisma.$transaction((tx) => resolveActor(tx, session.user.id));
  return {
    actor,
    name: session.user.name,
    email: session.user.email,
    twoFactorEnabled: session.user.twoFactorEnabled === true,
  };
}

/**
 * อ่าน session จาก headers แล้วคืน Actor
 * ผู้ที่มีบทบาท approver หรือ system_admin ต้องเปิด TOTP แล้วเท่านั้น
 * (Better Auth บังคับ TOTP ทุกครั้งที่เข้าด้วยรหัสผ่านสำหรับผู้ที่เปิดไว้)
 */
export async function requireActor(headers: Headers): Promise<Actor> {
  const { actor, twoFactorEnabled } = await requireSession(headers);
  if (requiresTwoFactor(actor.roles) && !twoFactorEnabled) {
    throw new IdentityError("TWO_FACTOR_REQUIRED", "Two-factor authentication must be enabled for this role");
  }
  return actor;
}
