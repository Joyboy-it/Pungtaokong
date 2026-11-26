import type { ApprovalErrorCode } from "./decide";

export type ApprovalStoreErrorCode = ApprovalErrorCode | "ALREADY_OPEN" | "CASE_NOT_FOUND";

export class ApprovalError extends Error {
  constructor(
    public readonly code: ApprovalStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApprovalError";
  }
}
