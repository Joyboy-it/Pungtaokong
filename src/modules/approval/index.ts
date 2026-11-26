import { act, listByStatus, open, statusOf } from "./internal/store";

export { decide } from "./internal/decide";
export const approval = { open, act, statusOf, listByStatus };

export { ApprovalError } from "./internal/errors";
export type { ApprovalStoreErrorCode } from "./internal/errors";
export type { ApprovalCaseRow, OpenInput } from "./internal/store";
export type {
  Action,
  ApprovalErrorCode,
  DecideInput,
  DecideResult,
  Path,
  Requirement,
  Status,
} from "./internal/decide";
