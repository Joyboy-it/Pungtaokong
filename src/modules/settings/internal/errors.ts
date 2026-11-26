export type SettingsErrorCode =
  | "FORBIDDEN"
  | "REASON_REQUIRED"
  | "DEPTH_EXCEEDED"
  | "KIND_MISMATCH"
  | "CATEGORY_NOT_FOUND"
  | "ACCOUNT_NOT_FOUND"
  | "ACCOUNT_TYPE_MISMATCH"
  | "ACCOUNT_INACTIVE"
  | "DUPLICATE_NAME"
  | "LIMITS_INVALID"
  | "NO_LIMITS";

export class SettingsError extends Error {
  constructor(
    public readonly code: SettingsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SettingsError";
  }
}
