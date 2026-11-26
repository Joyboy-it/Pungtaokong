export type IdentityErrorCode =
  | "UNAUTHENTICATED"
  | "TWO_FACTOR_REQUIRED"
  | "FORBIDDEN"
  | "SELF_GRANT"
  | "TIER_REQUIRED"
  | "REASON_REQUIRED"
  | "DUPLICATE_ROLE"
  | "USER_NOT_FOUND";

export class IdentityError extends Error {
  constructor(
    public readonly code: IdentityErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "IdentityError";
  }
}
