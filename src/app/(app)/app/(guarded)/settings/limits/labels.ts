import type { SettingsErrorCode } from "@/modules/settings";

const MESSAGES: Partial<Record<SettingsErrorCode, string>> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้",
  REASON_REQUIRED: "กรุณากรอกเหตุผล",
  LIMITS_INVALID: "ตารางวงเงินไม่ถูกต้อง กรุณาตรวจสอบทุกช่วงอีกครั้ง",
};

/** ข้อความภาษาไทยของ SettingsError ที่เกี่ยวกับวงเงิน (คืน null ถ้าไม่ใช่รหัสของหน้านี้) */
export function limitsErrorMessage(code: SettingsErrorCode): string | null {
  return MESSAGES[code] ?? null;
}
