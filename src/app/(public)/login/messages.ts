export type LoginMessageKind =
  | "invalid_credentials"
  | "invalid_code"
  | "invalid_backup_code"
  | "locked"
  | "passkey_failed"
  | "network";

const MESSAGES: Record<LoginMessageKind, string> = {
  // ข้อความเดียวสำหรับทุกกรณีเกี่ยวกับตัวตน ไม่บอกว่าอีเมลนี้มีในระบบหรือไม่
  invalid_credentials: "อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  invalid_code: "รหัส 6 หลักไม่ถูกต้องหรือหมดอายุ กรุณาดูรหัสใหม่จากแอปยืนยันตัวตนแล้วกรอกอีกครั้ง",
  invalid_backup_code: "รหัสสำรองไม่ถูกต้องหรือเคยใช้ไปแล้ว รหัสสำรองแต่ละรหัสใช้ได้ครั้งเดียว กรุณาลองรหัสอื่น",
  locked: "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง",
  passkey_failed:
    "เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้าไม่สำเร็จ กรุณาลองอีกครั้ง หรือเข้าด้วยอีเมลและรหัสผ่านแทน",
  network: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
};

export function loginMessage(kind: LoginMessageKind): string {
  return MESSAGES[kind];
}

/**
 * แปลง error ของ Better Auth เป็นประเภทข้อความ
 * ทุกข้อผิดพลาดที่เกี่ยวกับตัวตนรวมเป็น `fallback` เดียว เพื่อไม่เปิดเผยว่าอีเมลมีในระบบหรือไม่
 */
export function errorKind(
  error: { status?: number } | null | undefined,
  fallback: Exclude<LoginMessageKind, "locked" | "network" | "passkey_failed">,
): LoginMessageKind {
  const status = error?.status;
  if (status === 429) return "locked";
  if (status === undefined || status === 0 || status >= 500) return "network";
  return fallback;
}
