export type IdentityErrorCode =
  | "UNAUTHENTICATED"
  | "TWO_FACTOR_REQUIRED"
  | "FORBIDDEN"
  | "SELF_GRANT"
  | "TIER_REQUIRED"
  | "REASON_REQUIRED"
  | "DUPLICATE_ROLE"
  | "USER_NOT_FOUND"
  | "WEAK_PASSWORD"
  | "EMAIL_TAKEN"
  | "INVALID_EMAIL"
  | "ALREADY_BOOTSTRAPPED"
  | "LAST_ADMIN"
  | "INVALID_TEXT_SIZE";

export class IdentityError extends Error {
  constructor(
    public readonly code: IdentityErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "IdentityError";
  }
}
