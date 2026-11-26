import type { AccountType } from "@/modules/ledger";

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "asset", label: "สินทรัพย์" },
  { value: "liability", label: "หนี้สิน" },
  { value: "equity", label: "ทุน" },
  { value: "revenue", label: "รายได้" },
  { value: "expense", label: "ค่าใช้จ่าย" },
];

export function accountTypeLabel(type: AccountType): string {
  return ACCOUNT_TYPES.find((t) => t.value === type)?.label ?? type;
}

/** ข้อความของ LedgerError ที่ผู้ใช้หน้าผังบัญชีอาจเจอ รหัสอื่นใช้ข้อความกลาง */
const MESSAGES: Record<string, string> = {
  REASON_REQUIRED: "กรุณากรอกเหตุผล",
  ACCOUNT_NOT_FOUND: "ไม่พบบัญชีนี้ในระบบ",
};

export const FORBIDDEN_MESSAGE = "คุณไม่มีสิทธิ์ทำรายการนี้";
export const DUPLICATE_CODE_MESSAGE = "รหัสบัญชีนี้ถูกใช้แล้ว กรุณาใช้รหัสอื่น";
export const ACCOUNT_CODE_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.-]{0,19}$/;

export function accountErrorMessage(code: string): string {
  return MESSAGES[code] ?? "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง";
}
