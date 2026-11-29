import { act, requestReversal } from "./internal/act";
import { createDraft, saveDraft } from "./internal/draft";
import { attachFile, openFile, removeFile } from "./internal/files";
import { get, list } from "./internal/read";
import { preview } from "./internal/submit";

export const expenses = {
  createDraft,
  saveDraft,
  attachFile,
  removeFile,
  openFile,
  preview,
  act,
  get,
  list,
  requestReversal,
};

export { PAGE_SIZE } from "./internal/types";
export { ExpenseError } from "./internal/errors";
export type { ExpenseErrorCode } from "./internal/errors";
export type {
  ExpenseAction,
  ExpenseDetail,
  ExpenseDraftInput,
  ExpenseDuplicate,
  ExpenseFlag,
  ExpenseLineInput,
  ExpensePreview,
  ExpenseRow,
  ExpenseWarning,
  PaymentInput,
  PaymentMethod,
} from "./internal/types";
