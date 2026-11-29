import type { Status } from "@/modules/approval";
import type { DocumentRow } from "@/modules/documents";

export const RECORD_TYPE = "expense";
export const PAGE_SIZE = 10;
export const MAX_FILES = 10;

export type ExpenseFlag = "backdated" | "no_evidence" | "duplicate";
export type PaymentMethod = "cash" | "transfer" | "cheque";

/** quantity และ unitPrice ส่งมาพร้อมกันหรือไม่ส่งเลย ไม่ส่ง = จำนวน 1 ราคาเท่า amount ส่งแล้ว amount ต้องเท่ากับ จำนวน × ราคา ปัด 2 ตำแหน่ง */
export type ExpenseLineInput = { categoryId: string; description: string; amount: string; quantity?: string; unitPrice?: string };

/** ฟิลด์ที่ไม่ส่งมา = คงเดิม; vendorRef / เหตุผลต่าง ๆ ส่ง null หรือข้อความว่างเพื่อล้างค่า */
export type ExpenseDraftInput = {
  payee?: string;
  vendorRef?: string | null;
  expenseDate?: string;
  description?: string | null;
  backdatedReason?: string | null;
  noEvidenceReason?: string | null;
  duplicateAckReason?: string | null;
  lines?: ExpenseLineInput[];
};

export type PaymentInput = {
  paidOn: string;
  financialAccountId: string;
  method: PaymentMethod;
  chequeNo?: string;
  chequeDate?: string;
};

export type ExpenseAction = "submit" | "review" | "approve" | "sendBack" | "reject" | "cancel" | "pay";
export type ExpenseWarning = "ACCOUNT_BALANCE_LOW";

export type ExpenseRow = {
  id: string;
  makerId: string;
  makerName: string;
  payee: string | null;
  vendorRef: string | null;
  expenseDate: string | null;
  total: string;
  status: Status;
  round: number;
  flags: ExpenseFlag[];
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

export type ExpenseDuplicate = {
  id: string;
  payee: string | null;
  vendorRef: string | null;
  expenseDate: string | null;
  total: string;
  status: Status;
  docNumber: string | null;
};

export type ExpenseDetail = ExpenseRow & {
  description: string | null;
  backdatedReason: string | null;
  noEvidenceReason: string | null;
  duplicateAckReason: string | null;
  lines: {
    id: string;
    categoryId: string;
    categoryName: string;
    description: string;
    /** เช่น "2.5" หรือ "1" */
    quantity: string;
    /** แถวเก่าที่ไม่มีราคาต่อหน่วยใช้ยอดบรรทัด */
    unitPrice: string;
    amount: string;
  }[];
  files: DocumentRow[];
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  payment: {
    paidOn: string;
    financialAccountId: string;
    method: PaymentMethod;
    chequeNo: string | null;
    chequeDate: string | null;
    journalEntryId: string;
  } | null;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};

export type ExpensePreview = {
  total: string;
  /** ฟิลด์ที่ต้องกรอกก่อนส่งตรวจ */
  missing: string[];
  /** ธงที่จะติดถ้าส่งตอนนี้ */
  flags: ExpenseFlag[];
  duplicates: ExpenseDuplicate[];
};
