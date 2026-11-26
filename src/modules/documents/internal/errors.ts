export type DocumentErrorCode =
  | "INVALID_TYPE"
  | "EMPTY"
  | "TOO_LARGE"
  | "NOT_FOUND"
  | "REASON_REQUIRED"
  | "STORAGE_NOT_CONFIGURED"
  | "ALREADY_REMOVED";

export class DocumentError extends Error {
  constructor(
    public readonly code: DocumentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DocumentError";
  }
}
