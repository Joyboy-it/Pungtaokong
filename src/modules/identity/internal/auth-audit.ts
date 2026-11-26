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
