import { ApprovalError } from "@/modules/approval";
import { AuctionError } from "@/modules/auction";
import type { AuctionErrorCode } from "@/modules/auction";
import { DocumentError } from "@/modules/documents";
import { DonationError } from "@/modules/donations";
import type { DonationErrorCode } from "@/modules/donations";
import { ExpenseError } from "@/modules/expenses";
import { LedgerError } from "@/modules/ledger";
import { MemberError } from "@/modules/members";
import type { MemberErrorCode } from "@/modules/members";
import { PartyError } from "@/modules/parties";
import type { PartyErrorCode } from "@/modules/parties";
import { ReversalError } from "@/modules/reversals";
import { TreasuryError } from "@/modules/treasury";
import { FIELD_LABELS } from "./field-labels";

const FORBIDDEN = "คุณไม่มีสิทธิ์ทำรายการนี้";
const REASON_REQUIRED = "กรุณากรอกเหตุผล";
const NOT_FOUND = "ไม่พบรายการนี้ในระบบ";
const INVALID = "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง";

const PARTY: Record<PartyErrorCode, string> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์จัดการบุคคลภายนอก หน้านี้สำหรับผู้บันทึกรายการ",
  NOT_FOUND,
  INVALID: "บุคคลนี้ลบข้อมูลส่วนตัวแล้ว จึงเลือกหรือแก้ไขไม่ได้",
  INCOMPLETE: "กรุณากรอกชื่อ",
  REASON_REQUIRED,
  PARTY_IN_USE: "คนนี้มีรายการประมูลหรือบริจาคแล้ว ลบไม่ได้",
};

const TREASURY: Record<TreasuryError["code"], string> = {
  FORBIDDEN: "คุณไม่มีสิทธิ์จัดการบัญชีเงิน ส่วนนี้สำหรับผู้ดูแลการเงิน",
  REASON_REQUIRED,
  DUPLICATE_NAME: "ชื่อนี้ถูกใช้แล้ว กรุณาใช้ชื่ออื่น",
  NOT_FOUND,
  NOT_EMPTY: "ปิดใช้งานไม่ได้ เพราะยังมียอดคงเหลือ กรุณาใช้หรือโอนให้หมดก่อน",
  INVALID,
  INACTIVE: "บัญชีเงินนี้ปิดใช้งานแล้ว",
  OPENING_EXISTS: "บัญชีเงินนี้มียอดยกมาอยู่แล้ว หากต้องแก้ไขให้ยกเลิกรายการเดิมก่อน",
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
  SAME_ACCOUNT: "บัญชีต้นทางและบัญชีปลายทางต้องเป็นคนละบัญชีกัน",
  INSUFFICIENT_BALANCE: "ยอดคงเหลือของบัญชีต้นทางไม่พอสำหรับการโอนนี้",
  BEFORE_OPENING: "วันที่โอนต้องไม่ก่อนวันที่ยกยอดของบัญชีต้นทางและปลายทาง หรือบัญชียังไม่ได้บันทึกยอดยกมา",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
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

export { FIELD_LABELS };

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
  PAYMENT_PROOF_REQUIRED: "การโอนต้องแนบหลักฐานการจ่ายก่อน",
  CATEGORY_INVALID: "หมวดที่เลือกใช้ไม่ได้ กรุณาเลือกหมวดใหม่",
  ACCOUNT_INVALID: "บัญชีเงินที่เลือกใช้ไม่ได้ กรุณาเลือกบัญชีอื่น",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
  NOT_POSTED: "ยกเลิกรายการได้เฉพาะรายการที่จ่ายแล้ว",
};

const AUCTION: Record<Exclude<AuctionErrorCode, "INCOMPLETE">, string> = {
  FORBIDDEN,
  NOT_FOUND,
  INVALID,
  DATE_INVALID: "วันที่ไม่ถูกต้อง กรุณาเลือกวันที่ใหม่",
  DATE_FUTURE: "วันที่ต้องไม่เป็นวันในอนาคต",
  DATE_ORDER: "ลำดับวันที่ไม่ถูกต้อง เช่น วันครบกำหนดก่อนวันที่ประมูล วันที่รับเงินก่อนวันที่ขาย หรือวันนัดชำระเป็นวันที่ผ่านมาแล้ว",
  AMOUNT_INVALID: "กรอกยอดเป็นตัวเลขที่มากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 1,500.00",
  REASON_REQUIRED,
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
  NOT_POSTED: "ทำรายการนี้ได้เฉพาะรายการที่บันทึกบัญชีแล้ว",
  NOT_OUTSTANDING: "ยอดขายนี้ไม่มียอดค้างแล้ว",
  HAS_ACTIVE_CHILDREN: "ยกเลิกยอดขายไม่ได้ เพราะมีการรับชำระหรือตัดหนี้ที่ยังไม่ถูกยกเลิก กรุณายกเลิกรายการเหล่านั้นก่อน",
  OVERPAYMENT: "ยอดที่รับเกินยอดค้างของผู้ประมูล ระบบไม่รับเงินล่วงหน้า กรุณาลดยอดให้ไม่เกินยอดค้าง",
  EXCEEDS_OUTSTANDING: "ยอดที่ตัดเกินยอดค้างของรายการนี้ กรุณาลดยอดให้ไม่เกินยอดค้าง",
  PAYMENT_PROOF_REQUIRED: "การโอนต้องแนบหลักฐานการรับเงินก่อนส่งตรวจสอบ",
  ACCOUNT_INVALID: "บัญชีเงินที่เลือกใช้ไม่ได้ กรุณาเลือกบัญชีอื่น",
  PAID_BEFORE_OPENING: "วันที่รับเงินต้องไม่ก่อนวันที่ยกยอดของบัญชีเงินนี้ หรือบัญชีนี้ยังไม่ได้บันทึกยอดยกมา",
  SALE_REVERSED: "ยอดขายนี้ถูกยกเลิกแล้ว ทำรายการต่อไม่ได้",
  REVERSAL_PENDING: "มีคำขอยกเลิกยอดขายนี้ค้างอยู่ ทำรายการต่อไม่ได้จนกว่าคำขอจะเสร็จ",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
  PRODUCT_CODE_TAKEN: "รหัสสินค้านี้ถูกใช้แล้ว กรุณาใช้รหัสอื่น",
  PRODUCT_IN_USE: "สินค้านี้ถูกใช้ในยอดขายแล้ว ลบไม่ได้ ให้ปิดใช้งานแทน",
};

const DONATION: Record<Exclude<DonationErrorCode, "INCOMPLETE">, string> = {
  FORBIDDEN,
  NOT_FOUND,
  INVALID,
  DATE_INVALID: "วันที่ไม่ถูกต้อง กรุณาเลือกวันที่ใหม่",
  AMOUNT_INVALID: "กรอกยอดเป็นตัวเลขที่มากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 1,500.00",
  REASON_REQUIRED,
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
  NOT_POSTED: "ยกเลิกได้เฉพาะรายการที่บันทึกบัญชีแล้ว",
  ACCOUNT_INVALID: "บัญชีเงินที่เลือกใช้ไม่ได้ กรุณาเลือกบัญชีอื่น",
  PAID_BEFORE_OPENING: "วันที่รับเงินต้องไม่ก่อนวันที่ยกยอดของบัญชีเงินนี้ หรือบัญชีนี้ยังไม่ได้บันทึกยอดยกมา",
  PAYMENT_PROOF_REQUIRED: "การโอนต้องแนบสลิปก่อนส่งตรวจสอบ",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
  DONOR_IN_USE: "ผู้บริจาคนี้มีรายการบริจาคแล้ว ลบไม่ได้",
};

const MEMBER: Record<Exclude<MemberErrorCode, "INCOMPLETE">, string> = {
  FORBIDDEN,
  NOT_FOUND,
  INVALID,
  AMOUNT_INVALID: "กรอกยอดเป็นตัวเลขที่มากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 1,500.00",
  NOT_DRAFT: "แก้ไขได้เฉพาะรายการที่ยังเป็นร่าง",
  NOT_POSTED: "ยกเลิกได้เฉพาะรายการที่บันทึกบัญชีแล้ว",
  ACCOUNT_INVALID: "บัญชีเงินที่เลือกใช้ไม่ได้ กรุณาเลือกบัญชีอื่น",
  PAID_BEFORE_OPENING: "วันที่รับเงินต้องไม่ก่อนวันที่ยกยอดของบัญชีเงินนี้ หรือบัญชีนี้ยังไม่ได้บันทึกยอดยกมา",
  PAYMENT_PROOF_REQUIRED: "การโอนต้องแนบสลิปก่อนส่งตรวจสอบ",
  FILE_LIMIT: "แนบไฟล์ได้ไม่เกิน 10 ไฟล์ต่อรายการ",
  MEMBER_IN_USE: "สมาชิกคนนี้มีรายการจำหน่ายรหัสแล้ว ลบไม่ได้",
  MEMBER_HAS_CODE: "สมาชิกคนนี้มีรหัสอยู่แล้ว หนึ่งคนมีได้หนึ่งรหัส ถ้าจะเปลี่ยนรหัส ต้องยกเลิกรายการจำหน่ายเดิมก่อน",
  CODE_INVALID: "รหัสสมาชิกต้องเป็นตัวเลข 1-8 หลัก และไม่มีเลข 0 นำหน้า",
  CODE_TAKEN: "รหัสนี้ถูกจำหน่ายหรือมีอยู่ในทะเบียนแล้ว กรุณาเลือกรหัสอื่น",
  CODE_LOCKED: "รหัสนี้ถูกล็อกไว้ประมูล จำหน่ายไม่ได้จนกว่าผู้ดูแลการเงินจะปลดล็อก",
  MEANING_INVALID: "กรอกทั้งข้อความสั้นและข้อความยาว ข้อความสั้นไม่เกิน 80 ตัวอักษร ข้อความยาวไม่เกิน 1,000 ตัวอักษร",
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
  if (error instanceof DonationError) {
    if (error.code !== "INCOMPLETE") return DONATION[error.code];
    const names = (error.fields ?? []).map((field) => FIELD_LABELS[field] ?? field);
    return names.length > 0 ? `กรอกข้อมูลให้ครบก่อน ยังขาด: ${names.join(", ")}` : "กรอกข้อมูลให้ครบก่อน";
  }
  if (error instanceof MemberError) {
    if (error.code !== "INCOMPLETE") return MEMBER[error.code];
    const names = (error.fields ?? []).map((field) => FIELD_LABELS[field] ?? field);
    return names.length > 0 ? `กรอกข้อมูลให้ครบก่อน ยังขาด: ${names.join(", ")}` : "กรอกข้อมูลให้ครบก่อน";
  }
  if (error instanceof PartyError) return PARTY[error.code];
  if (error instanceof AuctionError) {
    if (error.code !== "INCOMPLETE") return AUCTION[error.code];
    const names = (error.fields ?? []).map((field) => FIELD_LABELS[field] ?? field);
    return names.length > 0 ? `กรอกข้อมูลให้ครบก่อน ยังขาด: ${names.join(", ")}` : "กรอกข้อมูลให้ครบก่อน";
  }
  if (error instanceof LedgerError && (error.code === "ACCOUNT_NOT_FOUND" || error.code === "ACCOUNT_INACTIVE")) {
    return "ผังบัญชียังไม่มีบัญชีที่ระบบต้องใช้ (เงินสด เงินฝากธนาคาร หรือยอดยกมา) กรุณาติดต่อผู้ดูแลการเงิน";
  }
  return null;
}
