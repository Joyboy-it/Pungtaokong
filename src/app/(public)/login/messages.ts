export type LoginMessageKind = "invalid_credentials" | "locked" | "network";

const MESSAGES: Record<LoginMessageKind, string> = {
  // ข้อความเดียวสำหรับทุกกรณีเกี่ยวกับตัวตน ไม่บอกว่าชื่อนี้มีในระบบหรือไม่
  invalid_credentials: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  locked: "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง",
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
  fallback: Exclude<LoginMessageKind, "locked" | "network">,
): LoginMessageKind {
  const status = error?.status;
  if (status === 429) return "locked";
  if (status === undefined || status === 0 || status >= 500) return "network";
  return fallback;
}
