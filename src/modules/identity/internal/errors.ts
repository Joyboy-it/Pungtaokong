export type IdentityErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "SELF_GRANT"
  | "TIER_REQUIRED"
  | "REASON_REQUIRED"
  | "DUPLICATE_ROLE"
  | "USER_NOT_FOUND"
  | "WEAK_PASSWORD"
  | "EMAIL_TAKEN"
  | "INVALID_EMAIL"
  | "USERNAME_TAKEN"
  | "INVALID_USERNAME"
  | "ALREADY_BOOTSTRAPPED"
  | "LAST_ADMIN"
  | "INVALID_TEXT_SIZE"
  | "INVALID_LANGUAGE";

export class IdentityError extends Error {
  constructor(
    public readonly code: IdentityErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "IdentityError";
  }
}
