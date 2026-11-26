import type { Status } from "@/modules/approval";
import type { ExpenseFlag, PaymentMethod } from "@/modules/expenses";

export const FLAG_LABELS: Record<ExpenseFlag, string> = {
  backdated: "บันทึกย้อนหลัง",
  no_evidence: "ไม่มีหลักฐาน",
  duplicate: "อาจซ้ำกับรายการอื่น",
};

export const FLAG_HINTS: Record<ExpenseFlag, string> = {
  backdated: "วันที่ของรายจ่ายห่างจากวันที่บันทึกเกิน 7 วัน",
  no_evidence: "ไม่ได้แนบไฟล์หลักฐาน",
  duplicate: "มีรายจ่ายอื่นที่เลขที่ใบเสร็จ ผู้รับเงิน วันที่ และยอดรวมตรงกัน",
};

/** สถานะที่ใช้กรองรายการ (ชื่อตรงกับป้ายสถานะ) */
export const FILTER_STATUSES: { value: Status; label: string }[] = [
  { value: "draft", label: "ร่าง" },
  { value: "pending_review", label: "รอตรวจสอบ" },
  { value: "pending_approval", label: "รออนุมัติ" },
  { value: "approved", label: "อนุมัติแล้ว" },
  { value: "posted", label: "จ่ายแล้ว" },
  { value: "rejected", label: "ไม่อนุมัติ" },
  { value: "cancelled", label: "ยกเลิกแล้ว" },
];

export const PAYMENT_METHODS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "cash", label: "เงินสด", hint: "จ่ายเป็นเงินสดจากบัญชีเงินสด" },
  { value: "transfer", label: "โอนเงิน", hint: "ต้องแนบสลิปหรือหลักฐานการโอน" },
  { value: "cheque", label: "เช็ค", hint: "ต้องกรอกเลขที่เช็คและแนบหลักฐาน" },
];

export const DOCUMENT_KINDS = [
  { value: "receipt", label: "ใบเสร็จ" },
  { value: "invoice", label: "ใบแจ้งหนี้" },
  { value: "quote", label: "ใบเสนอราคา" },
  { value: "other", label: "เอกสารอื่น" },
] as const;

export const GENERAL_PURPOSE = "เงินทั่วไป";
