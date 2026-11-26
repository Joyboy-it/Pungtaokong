import { ApprovalError } from "@/modules/approval";
import { DocumentError } from "@/modules/documents";
import { ExpenseError } from "@/modules/expenses";
import { LedgerError } from "@/modules/ledger";
import { ReversalError } from "@/modules/reversals";
import { SettingsError } from "@/modules/settings";
import { TreasuryError } from "@/modules/treasury";

const FORBIDDEN = "คุณไม่มีสิทธิ์ทำรายการนี้";
const REASON_REQUIRED = "กรุณากรอกเหตุผล";
const NOT_FOUND = "ไม่พบรายการนี้ในระบบ";
const INVALID = "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง";

const TREASURY: Record<TreasuryError["code"], string> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์จัดการบัญชีเงินและวัตถุประสงค์ของเงิน ส่วนนี้สำหรับผู้ดูแลการเงิน",
  REASON_REQUIRED,
  DUPLICATE_NAME: "ชื่อนี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น",
  NOT_FOUND,
  NOT_EMPTY: "ปิดใช้งานไม่ได้ เพราะยังมียอดคงเหลือหรือเงินที่กันไว้ กรุณาใช้หรือโอนให้หมดก่อน",
  PURPOSE_INSUFFICIENT: "เงินของวัตถุประสงค์นี้ไม่พอ กรุณาตรวจยอดคงเหลือที่หน้า เงิน",
  ALREADY_COMMITTED: "รายการนี้ถูกกันเงินไว้แล้ว",
  INVALID,
  INACTIVE: "บัญชีเงินหรือวัตถุประสงค์นี้ปิดใช้งานแล้ว",
  OPENING_EXISTS: "บัญชีเงินนี้มียอดยกมาอยู่แล้ว หากต้องแก้ไขให้ยกเลิกรายการเดิมก่อน",
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
};

const APPROVAL: Record<ApprovalError["code"], string> = {
  ILLEGAL_TRANSITION: "ทำขั้นตอนนี้ไม่ได้ในสถานะปัจจุบัน หน้าจออาจไม่ทันสมัย กรุณาโหลดหน้าใหม่",
  NOT_PERMITTED: "คุณไม่มีสิทธิ์ทำขั้นตอนนี้",
  SAME_AS_MAKER: "คุณเป็นผู้บันทึกรายการนี้ จึงตรวจสอบหรืออนุมัติเองไม่ได้",
  SAME_AS_REVIEWER: "คุณเป็นผู้ตรวจสอบรายการนี้แล้ว จึงอนุมัติเองไม่ได้",
  ALREADY_APPROVED: "คุณอนุมัติรายการนี้ไปแล้ว ต้องรอผู้อนุมัติคนอื่น",
  TIER_TOO_LOW: "ระดับผู้อนุมัติของคุณต่ำกว่าที่รายการนี้กำหนด",
  REASON_REQUIRED,
  ALREADY_OPEN: INVALID,
  CASE_NOT_FOUND: NOT_FOUND,
};

const REVERSAL: Record<ReversalError["code"], string> = {
  FORBIDDEN,
  REASON_REQUIRED,
  ALREADY_REQUESTED: "มีคำขอยกเลิกรายการนี้อยู่แล้ว",
  ALREADY_REVERSED: "รายการนี้ถูกยกเลิกไปแล้ว",
  NOT_FOUND,
  INVALID,
  PURPOSE_NEGATIVE: "ยกเลิกรายการไม่ได้ เพราะเงินของวัตถุประสงค์ถูกใช้ไปแล้ว ยอดจะติดลบ",
};

const DOCUMENT: Record<DocumentError["code"], string> = {
  INVALID_TYPE: "รับเฉพาะไฟล์ JPEG, PNG และ PDF กรุณาเลือกไฟล์ใหม่",
  EMPTY: "ไฟล์นี้ว่างเปล่า กรุณาเลือกไฟล์ใหม่",
  TOO_LARGE: "ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้",
  NOT_FOUND: "ไม่พบไฟล์นี้",
  REASON_REQUIRED,
  STORAGE_NOT_CONFIGURED: "ยังไม่ได้ตั้งค่าที่เก็บไฟล์ กรุณาแจ้งผู้ดูแลระบบ",
  ALREADY_REMOVED: "ไฟล์นี้ถูกถอดออกแล้ว",
};

/** ชื่อฟิลด์ที่ขาดในภาษาไทย (ใช้ใน INCOMPLETE) */
export const FIELD_LABELS: Record<string, string> = {
  payee: "ผู้รับเงิน",
  expenseDate: "วันที่",
  lines: "รายการ",
  payment: "ข้อมูลการจ่าย",
  method: "วิธีจ่าย",
  chequeNo: "เลขที่เช็ค",
};

const EXPENSE: Record<Exclude<ExpenseError["code"], "INCOMPLETE">, string> = {
  FORBIDDEN,
  NOT_FOUND,
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
  DATE_FUTURE: "วันที่ต้องไม่เป็นวันในอนาคต",
  DATE_INVALID: "วันที่ไม่ถูกต้อง กรุณาเลือกวันที่ใหม่",
  AMOUNT_INVALID: "กรอกยอดเป็นตัวเลขที่มากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 1,500.00",
  PAID_BEFORE_EXPENSE: "วันที่จ่ายต้องไม่ก่อนวันที่ของรายจ่าย",
  PAID_BEFORE_OPENING: "วันที่จ่ายต้องไม่ก่อนวันที่ยกยอดของบัญชีเงินนี้ หรือบัญชีนี้ยังไม่ได้บันทึกยอดยกมา",
  REASON_REQUIRED: "วันที่ย้อนหลังเกิน 7 วัน กรุณาบอกเหตุผลที่บันทึกช้า",
  DUPLICATE_UNACKNOWLEDGED: "พบรายการที่อาจซ้ำกัน กรุณาบอกเหตุผลที่ยืนยันว่าไม่ซ้ำ",
  EVIDENCE_REQUIRED: "กรุณาแนบหลักฐาน หรือเลือก ไม่มีหลักฐาน แล้วบอกเหตุผล",
  PAYMENT_PROOF_REQUIRED: "การโอนและเช็คต้องแนบหลักฐานการจ่ายก่อน",
  CATEGORY_INVALID: "หมวดที่เลือกใช้ไม่ได้ กรุณาเลือกหมวดใหม่",
  PURPOSE_INVALID: "วัตถุประสงค์ที่เลือกใช้ไม่ได้ กรุณาเลือกใหม่",
  ACCOUNT_INVALID: "บัญชีเงินที่เลือกใช้ไม่ได้ กรุณาเลือกบัญชีอื่น",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
  NOT_POSTED: "ยกเลิกรายการได้เฉพาะรายการที่จ่ายแล้ว",
};

/**
 * แปลงข้อผิดพลาดของโมดูลเป็นข้อความไทยที่บอกวิธีแก้ คืน null ถ้าไม่รู้จัก (ผู้เรียกใช้ข้อความกลาง ไม่แสดงข้อความดิบ)
 */
export function domainErrorMessage(error: unknown): string | null {
  if (error instanceof TreasuryError) return TREASURY[error.code];
  if (error instanceof ApprovalError) return APPROVAL[error.code];
  if (error instanceof ReversalError) return REVERSAL[error.code];
  if (error instanceof DocumentError) return DOCUMENT[error.code];
  if (error instanceof ExpenseError) {
    if (error.code !== "INCOMPLETE") return EXPENSE[error.code];
    const names = (error.fields ?? []).map((field) => FIELD_LABELS[field] ?? field);
    return names.length > 0 ? `กรอกข้อมูลให้ครบก่อน ยังขาด: ${names.join(", ")}` : "กรอกข้อมูลให้ครบก่อน";
  }
  if (error instanceof SettingsError && error.code === "NO_LIMITS") {
    return "ยังไม่ได้ตั้งวงเงินอนุมัติ กรุณาแจ้งผู้ดูแลระบบ";
  }
  if (error instanceof LedgerError && (error.code === "ACCOUNT_NOT_FOUND" || error.code === "ACCOUNT_INACTIVE")) {
    return "ผังบัญชียังไม่มีบัญชีที่ระบบต้องใช้ (เงินสด เงินฝากธนาคาร หรือยอดยกมา) กรุณาติดต่อผู้ดูแลการเงิน";
  }
  return null;
}
