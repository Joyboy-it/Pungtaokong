import {
  createFinancialAccount,
  deactivateFinancialAccount,
  getFinancialAccount,
  listFinancialAccounts,
} from "./internal/accounts";
import { assertCovers, commit, release } from "./internal/commitments";
import { createPurpose, deactivatePurpose, listPurposes } from "./internal/purposes";

export const treasury = {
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
