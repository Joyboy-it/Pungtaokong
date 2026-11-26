import {
  createFinancialAccount,
  deactivateFinancialAccount,
  getFinancialAccount,
  listFinancialAccounts,
} from "./internal/accounts";
import { assertCovers, commit, release } from "./internal/commitments";
import { act, createDraft, get, list, requestReversal, saveDraft } from "./internal/opening";
import { createPurpose, deactivatePurpose, listPurposes } from "./internal/purposes";

export const treasury = {
  openingBalances: { createDraft, saveDraft, act, get, list, requestReversal },
  createFinancialAccount,
  deactivateFinancialAccount,
  listFinancialAccounts,
  getFinancialAccount,
  createPurpose,
  deactivatePurpose,
  listPurposes,
  commit,
  release,
  assertCovers,
};

export { TreasuryError } from "./internal/errors";
export type { TreasuryErrorCode } from "./internal/errors";
export type {
  FinancialAccountInfo,
  FinancialAccountRow,
  FinancialAccountType,
} from "./internal/accounts";
export type { PurposeRow } from "./internal/purposes";
export type { OpeningAction, OpeningBalanceDetail, OpeningLineInput } from "./internal/opening";
