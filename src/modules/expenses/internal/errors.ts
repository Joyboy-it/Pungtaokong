export type ExpenseErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "NOT_DRAFT"
  | "INCOMPLETE"
  | "DATE_FUTURE"
  | "DATE_INVALID"
  | "AMOUNT_INVALID"
  | "PAID_BEFORE_EXPENSE"
  | "PAID_BEFORE_OPENING"
  | "REASON_REQUIRED"
  | "DUPLICATE_UNACKNOWLEDGED"
  | "EVIDENCE_REQUIRED"
  | "PAYMENT_PROOF_REQUIRED"
  | "CATEGORY_INVALID"
  | "PURPOSE_INVALID"
  | "ACCOUNT_INVALID"
  | "FILE_LIMIT"
  | "NOT_POSTED";

export class ExpenseError extends Error {
  constructor(
    public readonly code: ExpenseErrorCode,
    message: string,
    /** ชื่อฟิลด์ที่ยังขาด (ใช้กับ INCOMPLETE) */
    public readonly fields?: string[],
  ) {
    super(message);
    this.name = "ExpenseError";
  }
}
