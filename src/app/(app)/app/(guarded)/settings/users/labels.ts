import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import type { IdentityErrorCode, Role } from "@/modules/identity";

const ROLE_LABELS: Record<Role, string> = {
  maker: "ผู้บันทึกรายการ",
  checker: "ผู้ตรวจสอบ",
  approver: "ผู้อนุมัติ",
  finance_admin: "ผู้ดูแลการเงิน",
  board: "กรรมการ",
  system_admin: "ผู้ดูแลระบบ",
};

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  maker: "บันทึกรายการรับ-จ่ายและส่งตรวจสอบ",
  checker: "ตรวจสอบรายการและดูรายงาน",
  approver: "อนุมัติรายการตามระดับที่กำหนด",
  finance_admin: "ดูแลหมวดหมู่ ผังบัญชี และบัญชีเงินของมูลนิธิ",
  board: "ดูรายงานและประวัติการเปลี่ยนแปลง",
  system_admin: "จัดการผู้ใช้และสิทธิ์ ตั้งค่าระบบ (ทำ ตรวจ หรืออนุมัติรายการเงินไม่ได้)",
};

export const ROLES = Object.keys(ROLE_LABELS) as Role[];

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

export function roleDescription(role: Role): string {
  return ROLE_DESCRIPTIONS[role];
}

const ERROR_MESSAGES: Record<IdentityErrorCode, string> = {
  UNAUTHENTICATED: "กรุณาเข้าสู่ระบบอีกครั้ง",
  TWO_FACTOR_REQUIRED: "บทบาทนี้ต้องเปิดการยืนยันตัวตนสองชั้นก่อนใช้งาน",
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้",
  SELF_GRANT: "ผู้ดูแลระบบให้บทบาทอื่นแก่ตัวเองไม่ได้ เพื่อไม่ให้คนเดียวทำและอนุมัติรายการเดียวกันได้",
  TIER_REQUIRED: "ผู้อนุมัติต้องเลือกระดับตั้งแต่ 1 ขึ้นไป",
  REASON_REQUIRED: "กรุณากรอกเหตุผล",
  DUPLICATE_ROLE: "เลือกบทบาทซ้ำกัน กรุณาตรวจสอบอีกครั้ง",
  USER_NOT_FOUND: "ไม่พบผู้ใช้นี้ในระบบ",
  WEAK_PASSWORD: `รหัสผ่านสั้นเกินไป ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
  EMAIL_TAKEN: "อีเมลนี้ถูกใช้แล้ว กรุณาใช้อีเมลอื่น",
  INVALID_EMAIL: "รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบเครื่องหมาย @ และชื่อโดเมน",
  ALREADY_BOOTSTRAPPED: "มีผู้ดูแลระบบอยู่แล้ว",
  LAST_ADMIN: "ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งคนเสมอ ไม่สามารถถอดสิทธิ์คนสุดท้ายได้",
  INVALID_TEXT_SIZE: "ขนาดตัวอักษรที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่",
};

export function identityErrorMessage(code: IdentityErrorCode): string {
  return ERROR_MESSAGES[code];
}
