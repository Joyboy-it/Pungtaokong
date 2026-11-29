export type PartyErrorCode =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "INCOMPLETE"
  | "REASON_REQUIRED"
  | "PARTY_IN_USE";

export class PartyError extends Error {
  constructor(
    public readonly code: PartyErrorCode,
    message: string,
    public readonly fields?: string[],
  ) {
    super(message);
    this.name = "PartyError";
  }
}
