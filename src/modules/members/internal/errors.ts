export type MemberErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "INCOMPLETE"
  | "AMOUNT_INVALID"
  | "NOT_DRAFT"
  | "NOT_POSTED"
  | "ACCOUNT_INVALID"
  | "PAID_BEFORE_OPENING"
  | "PAYMENT_PROOF_REQUIRED"
  | "FILE_LIMIT"
  | "MEMBER_IN_USE"
  | "MEMBER_HAS_CODE"
  | "CODE_INVALID"
  | "CODE_TAKEN"
  | "CODE_LOCKED"
  | "MEANING_INVALID";

export class MemberError extends Error {
  constructor(
    public readonly code: MemberErrorCode,
    message: string,
    public readonly fields?: string[],
  ) {
    super(message);
    this.name = "MemberError";
  }
}
