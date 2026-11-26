import { createAccount, deactivateAccount, findAccount, listAccounts } from "./internal/accounts";
import { balanceOf } from "./internal/balance";
import { postEntry, reverseEntry } from "./internal/entries";

export const ledger = {
  createAccount,
  deactivateAccount,
  findAccount,
  listAccounts,
  postEntry,
  reverseEntry,
  balanceOf,
};

export { LedgerError } from "./internal/errors";
export type { LedgerErrorCode } from "./internal/errors";
export type { AccountInfo, AccountSummary, AccountType } from "./internal/accounts";
export type { BalanceFilter } from "./internal/balance";
export type { LedgerLine, PostEntryInput } from "./internal/entries";
