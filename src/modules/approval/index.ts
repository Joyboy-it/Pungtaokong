import { act, historyOf, listByStatus, open, postDirect, statusOf, statusOfMany } from "./internal/store";

export { decide } from "./internal/decide";
export { canView } from "./internal/visibility";
export const approval = { open, act, postDirect, statusOf, statusOfMany, historyOf, listByStatus };

export { ApprovalError } from "./internal/errors";
export type { ApprovalStoreErrorCode } from "./internal/errors";
export type { ApprovalCaseRow, CaseSummary, HistoryRow, OpenInput } from "./internal/store";
export type {
  Action,
  ApprovalErrorCode,
  DecideInput,
  DecideResult,
  Path,
  Requirement,
  Status,
} from "./internal/decide";
