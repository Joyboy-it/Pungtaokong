// ส่วนที่ผูกกับ Better Auth และฐานข้อมูลโดยตรง (route handler, server action, เทส session)
import { prisma } from "@/lib/db";
import { auth } from "./internal/auth";
import { IdentityError } from "./internal/errors";
import { requiresTwoFactor } from "./internal/permissions";
import type { Actor } from "./internal/permissions";
import { resolveActor } from "./internal/roles";

export { auth };

/**
 * อ่าน session จาก headers แล้วคืน Actor
 * ผู้ที่มีบทบาท approver หรือ system_admin ต้องเปิด TOTP แล้วเท่านั้น
 * (Better Auth บังคับ TOTP ทุกครั้งที่เข้าด้วยรหัสผ่านสำหรับผู้ที่เปิดไว้)
 */
export async function requireActor(headers: Headers): Promise<Actor> {
  const session = await auth.api.getSession({ headers });
  if (!session) {
    throw new IdentityError("UNAUTHENTICATED", "Sign-in required");
  }
  const actor = await prisma.$transaction((tx) => resolveActor(tx, session.user.id));
  if (requiresTwoFactor(actor.roles) && session.user.twoFactorEnabled !== true) {
    throw new IdentityError("TWO_FACTOR_REQUIRED", "Two-factor authentication must be enabled for this role");
  }
  return actor;
}
