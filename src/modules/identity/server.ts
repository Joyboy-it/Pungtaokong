// ส่วนที่ผูกกับ Better Auth และฐานข้อมูลโดยตรง (route handler, server action, เทส session)
import { prisma } from "@/lib/db";
import { auth } from "./internal/auth";
import { IdentityError } from "./internal/errors";
import type { Actor } from "./internal/permissions";
import { resolveActor } from "./internal/roles";

export { auth };

export type SessionInfo = { actor: Actor; name: string; email: string; image: string | null };

/** อ่าน session จาก headers แล้วคืนผู้ใช้กับบทบาท โยน UNAUTHENTICATED เมื่อยังไม่เข้าสู่ระบบ */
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
    image: session.user.image ?? null,
  };
}

/** อ่าน session จาก headers แล้วคืน Actor */
export async function requireActor(headers: Headers): Promise<Actor> {
  const { actor } = await requireSession(headers);
  return actor;
}
