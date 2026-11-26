import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import type { AuditEvent } from "@/modules/audit";

/** ข้อมูลของคำขอ Better Auth ที่ใช้ตัดสินว่าต้องลง audit หรือไม่ (ไม่มีข้อมูลลับ) */
export type AuthRequestInfo = {
  path: string;
  userId: string | null;
  /** คำขอมีคุกกี้ challenge ของ two-factor = กำลังเข้าสู่ระบบขั้นที่สอง ไม่ใช่การตั้งค่า */
  pendingTwoFactor: boolean;
  succeeded: boolean;
  /** คำขอนี้ออก session ใหม่ให้ผู้ใช้ */
  newSession: boolean;
  ip?: string;
  userAgent?: string;
};

type Described = { action: string; method?: string } | null;

function classify(info: AuthRequestInfo): Described {
  switch (info.path) {
    case "/sign-in/email":
      return info.newSession ? { action: "sign_in", method: "password" } : null;
    case "/passkey/verify-authentication":
      return info.newSession ? { action: "sign_in", method: "passkey" } : null;
    case "/two-factor/verify-totp":
      if (!info.newSession) return null;
      return info.pendingTwoFactor ? { action: "sign_in", method: "totp" } : { action: "two_factor_enable" };
    case "/two-factor/verify-backup-code":
      return info.newSession ? { action: "sign_in", method: "backup_code" } : null;
    case "/change-password":
      return { action: "change_password" };
    case "/two-factor/disable":
      return { action: "two_factor_disable" };
    case "/two-factor/generate-backup-codes":
      return { action: "backup_codes_regenerate" };
    case "/passkey/verify-registration":
      return { action: "passkey_add" };
    case "/passkey/delete-passkey":
      return { action: "passkey_remove" };
    default:
      return null;
  }
}

/** แปลงคำขอที่สำเร็จเป็นเหตุการณ์ audit; คืน null ถ้าไม่ต้องบันทึก ไม่เก็บค่าใดนอกจากชื่อวิธีเข้าสู่ระบบ */
export function describeAuthEvent(info: AuthRequestInfo): AuditEvent | null {
  if (!info.succeeded || !info.userId) return null;
  const described = classify(info);
  if (!described) return null;
  return {
    actorId: info.userId,
    entityType: "user",
    entityId: info.userId,
    action: described.action,
    after: described.method ? { method: described.method } : undefined,
    ip: info.ip,
    userAgent: info.userAgent,
  };
}

export async function recordAuthEvent(tx: Tx, info: AuthRequestInfo): Promise<{ id: string } | null> {
  const event = describeAuthEvent(info);
  return event ? record(tx, event) : null;
}

type HookSession = { session: { ipAddress?: string | null; userAgent?: string | null }; user: { id: string } };

/** ส่วนของ context ใน hooks.after ของ Better Auth ที่ใช้ (กำหนดเองเพื่อให้เทสได้โดยไม่ต้องรัน Better Auth) */
export type AuthHookContext = {
  path: string;
  headers?: Headers;
  context: {
    returned?: unknown;
    newSession: HookSession | null;
    session: HookSession | null;
    createAuthCookie: (name: string) => { name: string };
  };
};

const TWO_FACTOR_CHALLENGE_COOKIE = "two_factor";

/**
 * บันทึกเหตุการณ์บัญชีหลัง Better Auth ทำงานเสร็จ ความล้มเหลวของ audit ไม่บล็อกการเข้าสู่ระบบ
 * (ฐานข้อมูลเดียวกับที่ใช้เข้าระบบ) แต่ต้องล็อกชื่อ error ไว้ ห้ามล็อกข้อความเพราะอาจมีข้อมูลลับ
 */
export async function handleAuthAudit(ctx: AuthHookContext): Promise<void> {
  try {
    const current = ctx.context.newSession ?? ctx.context.session;
    const challengeCookie = ctx.context.createAuthCookie(TWO_FACTOR_CHALLENGE_COOKIE).name;
    const info: AuthRequestInfo = {
      path: ctx.path,
      userId: current?.user.id ?? null,
      pendingTwoFactor: (ctx.headers?.get("cookie") ?? "").split(/;\s*/).some((c) => c.startsWith(`${challengeCookie}=`)),
      succeeded: !isAPIError(ctx.context.returned),
      newSession: ctx.context.newSession !== null,
      ip: current?.session.ipAddress ?? undefined,
      userAgent: current?.session.userAgent ?? undefined,
    };
    if (!describeAuthEvent(info)) return;
    await withTransaction((tx) => recordAuthEvent(tx, info));
  } catch (error) {
    console.error(`บันทึก audit เหตุการณ์บัญชีไม่สำเร็จ: ${error instanceof Error ? error.name : "UnknownError"}`);
  }
}

const authAuditHook = createAuthMiddleware(async (ctx) => handleAuthAudit(ctx));

/**
 * ต้องเป็น plugin ตัวสุดท้ายใน `plugins`: hooks.after ของผู้ใช้ทำงานก่อนของ plugin ทั้งหมด
 * ขณะนั้นการเข้าสู่ระบบของบัญชีที่เปิด TOTP ยังมี `newSession` อยู่ (plugin two-factor เพิ่งจะลบทิ้งทีหลัง)
 * ทำให้บันทึกผิดว่าเข้าสู่ระบบสำเร็จตั้งแต่ขั้นรหัสผ่าน
 */
export const authAuditPlugin = {
  id: "audit-account-events",
  hooks: { after: [{ matcher: () => true, handler: authAuditHook }] },
} satisfies BetterAuthPlugin;
