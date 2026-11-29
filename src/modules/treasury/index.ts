import {
  createFinancialAccount,
  deactivateFinancialAccount,
  getFinancialAccount,
  listFinancialAccounts,
} from "./internal/accounts";
import { act, createDraft, get, list, requestReversal, saveDraft } from "./internal/opening";

export const treasury = {
  openingBalances: { createDraft, saveDraft, act, get, list, requestReversal },
  createFinancialAccount,
  deactivateFinancialAccount,
  listFinancialAccounts,
  getFinancialAccount,
};

export { TreasuryError } from "./internal/errors";
export type { TreasuryErrorCode } from "./internal/errors";
export type {
  FinancialAccountInfo,
  FinancialAccountRow,
  FinancialAccountType,
} from "./internal/accounts";
export type { OpeningAction, OpeningBalanceDetail, OpeningLineInput } from "./internal/opening";
