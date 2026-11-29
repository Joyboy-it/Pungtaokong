export type SiteContentErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "SAME_PERSON"
  | "INVALID_STATE"
  | "REASON_REQUIRED"
  | "EMPTY"
  | "TOO_LARGE"
  | "INVALID_TYPE"
  | "STORAGE_NOT_CONFIGURED";

export class SiteContentError extends Error {
  readonly code: SiteContentErrorCode;

  constructor(code: SiteContentErrorCode, message: string) {
    super(message);
    this.name = "SiteContentError";
    this.code = code;
  }
}
