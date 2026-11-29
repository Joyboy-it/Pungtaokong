export type AuctionErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "INCOMPLETE"
  | "DATE_INVALID"
  | "DATE_FUTURE"
  | "DATE_ORDER"
  | "AMOUNT_INVALID"
  | "REASON_REQUIRED"
  | "EVENT_LOCKED"
  | "NOT_DRAFT"
  | "NOT_POSTED"
  | "NOT_OUTSTANDING"
  | "HAS_ACTIVE_CHILDREN"
  | "OVERPAYMENT"
  | "EXCEEDS_OUTSTANDING"
  | "PAYMENT_PROOF_REQUIRED"
  | "ACCOUNT_INVALID"
  | "PAID_BEFORE_OPENING"
  | "CHEQUE_CLEARED"
  | "ALREADY_CLEARED"
  | "CLEARED_BEFORE_OPENING"
  | "SALE_REVERSED"
  | "REVERSAL_PENDING"
  | "FILE_LIMIT"
  | "PRODUCT_CODE_TAKEN"
  | "PRODUCT_IN_USE";

export class AuctionError extends Error {
  constructor(
    public readonly code: AuctionErrorCode,
    message: string,
    /** ชื่อฟิลด์ที่ยังขาดหรือไม่ถูกต้อง (ใช้กับ INCOMPLETE และ INVALID) */
    public readonly fields?: string[],
  ) {
    super(message);
    this.name = "AuctionError";
  }
}
