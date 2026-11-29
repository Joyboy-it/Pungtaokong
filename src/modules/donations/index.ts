import * as donations from "./internal/donations";
import * as donors from "./internal/donors";

export const donation = {
  donors: {
    create: donors.create,
    update: donors.update,
    get: donors.get,
    list: donors.list,
    remove: donors.remove,
  },
  createDraft: donations.createDraft,
  saveDraft: donations.saveDraft,
  act: donations.act,
  get: donations.get,
  list: donations.list,
  requestReversal: donations.requestReversal,
  attachProof: donations.attachProof,
  openProof: donations.openProof,
};

export { DonationError } from "./internal/errors";
export type { DonationErrorCode } from "./internal/errors";
export { ANONYMOUS_NAME, PAGE_SIZE } from "./internal/types";
export type { DonationAction, DonationDetail, DonationDraftPatch, DonationMethod, DonationRow, DonorInput, DonorRow } from "./internal/types";
