import * as codes from "./internal/codes";
import * as meanings from "./internal/meanings";
import * as members_ from "./internal/members";
import * as sales from "./internal/sales";

export const members = {
  create: members_.create,
  update: members_.update,
  get: members_.get,
  list: members_.list,
  choices: members_.choices,
  remove: members_.remove,
  setPhoto: members_.setPhoto,
  removePhoto: members_.removePhoto,
  openPhoto: members_.openPhoto,
  codes: {
    create: codes.create,
    setLocked: codes.setLocked,
    available: codes.available,
    list: codes.list,
    lockNumbers: codes.lockNumbers,
    numbers: codes.numbers,
    publicNumbers: codes.publicNumbers,
    listMeanings: meanings.listMeanings,
    saveMeaning: meanings.saveMeaning,
    clearMeaning: meanings.clearMeaning,
  },
  sales: {
    createDraft: sales.createDraft,
    saveDraft: sales.saveDraft,
    act: sales.act,
    get: sales.get,
    list: sales.list,
    requestReversal: sales.requestReversal,
    attachProof: sales.attachProof,
    openProof: sales.openProof,
  },
};

export { parseMemberCode } from "./internal/code";
export { numberMeaning, numberMeaningLong } from "./internal/meaning";
export { canSeeMembers } from "./internal/access";
export { MemberError } from "./internal/errors";
export type { MemberErrorCode } from "./internal/errors";
export { MAX_FILES, MAX_LOCK_RANGE, MEMBER_CODE_SALE, NUMBERS_PER_PAGE, PAGE_SIZE } from "./internal/types";
export type {
  CodeRow,
  CodeStatus,
  MemberInput,
  MemberRow,
  NumberCell,
  NumberStatus,
  NumberTable,
  PublicNumberCell,
  PublicNumberStatus,
  PublicNumberTable,
  SaleAction,
  SaleDetail,
  SaleDraftPatch,
  SaleMethod,
  SaleRow,
} from "./internal/types";
export type { NumberMeaning } from "./internal/meanings";
