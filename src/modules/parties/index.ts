import * as parties from "./internal/parties";

export const party = {
  create: parties.create,
  update: parties.update,
  get: parties.get,
  list: parties.list,
  summary: parties.summary,
  remove: parties.remove,
  anonymize: parties.anonymize,
};

export { PartyError } from "./internal/errors";
export type { PartyErrorCode } from "./internal/errors";
export { ANONYMIZED_NAME, nameOnRecord } from "./internal/types";
export type { PartyCounts, PartyInput, PartyKind, PartyRoleFilter, PartyRow, PartySort } from "./internal/types";
