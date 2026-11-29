export type TreasuryErrorCode =
  | "FORBIDDEN"
  | "REASON_REQUIRED"
  | "DUPLICATE_NAME"
  | "NOT_FOUND"
  | "NOT_EMPTY"
  | "INVALID"
  | "INACTIVE"
  | "OPENING_EXISTS"
  | "NOT_DRAFT";

export class TreasuryError extends Error {
  constructor(
    public readonly code: TreasuryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "TreasuryError";
  }
}
