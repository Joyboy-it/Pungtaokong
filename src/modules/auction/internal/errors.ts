export type AuctionErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "INCOMPLETE"
  | "DATE_INVALID"
  | "DATE_FUTURE"
  | "REASON_REQUIRED"
  | "EVENT_LOCKED";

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
