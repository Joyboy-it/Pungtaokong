import {
  createFinancialAccount,
  deactivateFinancialAccount,
  getFinancialAccount,
  listFinancialAccounts,
} from "./internal/accounts";
import { act, createDraft, get, list, requestReversal, saveDraft } from "./internal/opening";
import {
  TRANSFER,
  act as actTransfer,
  attachProof as attachTransferProof,
  createDraft as createTransferDraft,
  get as getTransfer,
  list as listTransfers,
  listProofs as listTransferProofs,
  openProof as openTransferProof,
  removeProof as removeTransferProof,
  requestReversal as requestTransferReversal,
  saveDraft as saveTransferDraft,
} from "./internal/transfers";

export const treasury = {
  openingBalances: { createDraft, saveDraft, act, get, list, requestReversal },
  transfers: {
    createDraft: createTransferDraft,
    saveDraft: saveTransferDraft,
    act: actTransfer,
    get: getTransfer,
    list: listTransfers,
    requestReversal: requestTransferReversal,
    attachProof: attachTransferProof,
    removeProof: removeTransferProof,
    listProofs: listTransferProofs,
    openProof: openTransferProof,
  },
  createFinancialAccount,
  deactivateFinancialAccount,
  listFinancialAccounts,
  getFinancialAccount,
};

export { TRANSFER };
export { TreasuryError } from "./internal/errors";
export type { TreasuryErrorCode } from "./internal/errors";
export type {
  FinancialAccountInfo,
  FinancialAccountRow,
  FinancialAccountType,
} from "./internal/accounts";
export type { OpeningAction, OpeningBalanceDetail, OpeningLineInput } from "./internal/opening";
export type { TransferAction, TransferDetail, TransferDraftPatch } from "./internal/transfers";
