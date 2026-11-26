export type ReversalErrorCode =
  | "FORBIDDEN"
  | "REASON_REQUIRED"
  | "ALREADY_REQUESTED"
  | "ALREADY_REVERSED"
  | "NOT_FOUND"
  | "INVALID"
  | "PURPOSE_NEGATIVE";

export class ReversalError extends Error {
  constructor(
    public readonly code: ReversalErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ReversalError";
  }
}
