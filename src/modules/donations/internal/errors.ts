export type DonationErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "INCOMPLETE"
  | "DATE_INVALID"
  | "AMOUNT_INVALID"
  | "REASON_REQUIRED"
  | "NOT_DRAFT"
  | "NOT_POSTED"
  | "ACCOUNT_INVALID"
  | "PAID_BEFORE_OPENING"
  | "PAYMENT_PROOF_REQUIRED"
  | "FILE_LIMIT"
  | "DONOR_IN_USE";

export class DonationError extends Error {
  constructor(
    public readonly code: DonationErrorCode,
    message: string,
    public readonly fields?: string[],
  ) {
    super(message);
    this.name = "DonationError";
  }
}
