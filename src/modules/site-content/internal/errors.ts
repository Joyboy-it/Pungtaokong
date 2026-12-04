export type SiteContentErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "SAME_PERSON"
  | "INVALID_STATE"
  | "EMPTY"
  | "TOO_LARGE"
  | "INVALID_TYPE"
  | "STORAGE_NOT_CONFIGURED"
  | "STORAGE_FULL"
  | "OFFSET_MISMATCH";

export class SiteContentError extends Error {
  readonly code: SiteContentErrorCode;

  constructor(code: SiteContentErrorCode, message: string) {
    super(message);
    this.name = "SiteContentError";
    this.code = code;
  }
}
