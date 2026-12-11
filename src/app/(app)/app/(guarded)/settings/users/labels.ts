import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import type { IdentityErrorCode, Role } from "@/modules/identity";

const ROLE_LABELS: Record<Role, string> = {
  maker: "ผู้บันทึกรายการ",
  checker: "ผู้ตรวจสอบ",
  approver: "ผู้อนุมัติ",
  finance_admin: "ผู้ดูแลการเงิน",
  board: "กรรมการ",
  system_admin: "ผู้ดูแลระบบ",
  content_editor: "ผู้เขียนเนื้อหาเว็บ",
  content_publisher: "ผู้เผยแพร่เนื้อหาเว็บ",
};

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  maker: "บันทึกรายการรับ-จ่ายและส่งตรวจสอบ",
  checker: "ตรวจสอบรายการและดูรายงาน",
  approver: "อนุมัติรายการตามระดับที่กำหนด",
  finance_admin: "ดูแลหมวดหมู่ ผังบัญชี และบัญชีเงินของมูลนิธิ",
  board: "ดูรายงานและประวัติการเปลี่ยนแปลง",
  system_admin: "จัดการผู้ใช้และสิทธิ์ ตั้งค่าระบบ (ทำ ตรวจ หรืออนุมัติรายการเงินไม่ได้)",
  content_editor: "เขียนและแก้ข่าว โครงการ และเนื้อหาหน้าเว็บสาธารณะ (เผยแพร่เองไม่ได้)",
  content_publisher: "ตรวจและเผยแพร่เนื้อหาหน้าเว็บสาธารณะ (ต้องเป็นคนละคนกับผู้เขียน)",
};

/** บทบาทที่กำหนดให้คนใหม่ได้ ผู้อนุมัติเดิมยังแสดงชื่อได้แต่เลือกเพิ่มไม่ได้ */
export const ROLES: Role[] = (Object.keys(ROLE_LABELS) as Role[]).filter((role) => role !== "approver");

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

export function roleDescription(role: Role): string {
  return ROLE_DESCRIPTIONS[role];
}

const ERROR_MESSAGES: Record<IdentityErrorCode, string> = {
  UNAUTHENTICATED: "กรุณาเข้าสู่ระบบอีกครั้ง",
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้",
  SELF_GRANT: "ผู้ดูแลระบบให้บทบาทอื่นแก่ตัวเองไม่ได้ เพื่อไม่ให้คนเดียวทำและอนุมัติรายการเดียวกันได้",
  TIER_REQUIRED: "ผู้อนุมัติต้องเลือกระดับตั้งแต่ 1 ขึ้นไป",
  REASON_REQUIRED: "กรุณากรอกเหตุผล",
  DUPLICATE_ROLE: "เลือกบทบาทซ้ำกัน กรุณาตรวจสอบอีกครั้ง",
  USER_NOT_FOUND: "ไม่พบผู้ใช้นี้ในระบบ",
  WEAK_PASSWORD: `รหัสผ่านสั้นเกินไป ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
  EMAIL_TAKEN: "อีเมลนี้ถูกใช้แล้ว กรุณาใช้อีเมลอื่น",
  INVALID_EMAIL: "รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบเครื่องหมาย @ และชื่อโดเมน",
  USERNAME_TAKEN: "ชื่อผู้ใช้นี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น",
  INVALID_USERNAME: "ชื่อผู้ใช้ใช้ได้เฉพาะตัวอักษรภาษาอังกฤษตัวเล็ก ตัวเลข และขีดล่าง ความยาว 3 ถึง 30 ตัว",
  ALREADY_BOOTSTRAPPED: "มีผู้ดูแลระบบอยู่แล้ว",
  LAST_ADMIN: "ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งคนเสมอ ไม่สามารถถอดสิทธิ์คนสุดท้ายได้",
  INVALID_TEXT_SIZE: "ขนาดตัวอักษรที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่",
  INVALID_LANGUAGE: "ภาษาที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่",
  WRONG_PASSWORD: "รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง",
  LINE_ALREADY_LINKED: "บัญชีนี้ผูกไลน์ไว้แล้ว",
  LINE_NOT_LINKED: "บัญชีนี้ยังไม่ได้ผูกไลน์",
  LINE_LINK_EXPIRED: "การยืนยันหมดอายุ กรุณาลองผูกใหม่อีกครั้ง",
  LINE_TAKEN: "บัญชีไลน์นี้ถูกใช้กับเจ้าหน้าที่คนอื่นแล้ว",
};

export function identityErrorMessage(code: IdentityErrorCode): string {
  return ERROR_MESSAGES[code];
}
