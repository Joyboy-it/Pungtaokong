import type { SettingsErrorCode } from "@/modules/settings";

export const KINDS = [
  { value: "income", label: "รายรับ" },
  { value: "expense", label: "รายจ่าย" },
] as const;

const MESSAGES: Partial<Record<SettingsErrorCode, string>> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้",
  REASON_REQUIRED: "กรุณากรอกเหตุผล",
  DEPTH_EXCEEDED: "หมวดหมู่ซ้อนได้สองระดับเท่านั้น ไม่สามารถสร้างหมวดย่อยใต้หมวดย่อยได้",
  KIND_MISMATCH: "หมวดย่อยต้องเป็นชนิดเดียวกับหมวดหลัก (รายรับหรือรายจ่าย)",
  CATEGORY_NOT_FOUND: "ไม่พบหมวดหมู่นี้ในระบบ",
  ACCOUNT_NOT_FOUND: "ไม่พบบัญชีที่เลือกในผังบัญชี",
  ACCOUNT_TYPE_MISMATCH: "บัญชีที่เลือกไม่ตรงกับชนิดหมวด รายรับใช้บัญชีประเภทรายได้ รายจ่ายใช้บัญชีประเภทค่าใช้จ่าย",
  ACCOUNT_INACTIVE: "บัญชีที่เลือกปิดใช้งานแล้ว กรุณาเลือกบัญชีอื่น",
  DUPLICATE_NAME: "มีหมวดหมู่ชื่อนี้อยู่แล้วในระดับเดียวกัน กรุณาใช้ชื่ออื่น",
};

/** ข้อความภาษาไทยของ SettingsError ที่เกี่ยวกับหมวดหมู่ (คืน null ถ้าไม่ใช่รหัสของหน้านี้) */
export function categoryErrorMessage(code: SettingsErrorCode): string | null {
  return MESSAGES[code] ?? null;
}
