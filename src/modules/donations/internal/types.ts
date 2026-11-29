import type { Status } from "@/modules/approval";
import type { DocumentRow } from "@/modules/documents";

export const DONATION = "donation";
export const PAGE_SIZE = 10;
export const MAX_FILES = 10;
export const ANONYMOUS_NAME = "ไม่ระบุชื่อ";
export const UNKNOWN_NAME = "ไม่ทราบชื่อ";

export type DonationMethod = "cash" | "transfer" | "cheque";
export type DonationAction = "submit" | "review" | "sendBack" | "reject";

export type DonorInput = { name: string; phone?: string; address?: string; note?: string };
export type DonorRow = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  createdAt: Date;
};

export type DonationDraftPatch = {
  donorId?: string | null;
  amount?: string;
  method?: DonationMethod;
  financialAccountId?: string | null;
  chequeNo?: string;
  chequeBank?: string;
  chequeDate?: string;
  note?: string;
};

export type DonationRow = {
  id: string;
  donorId: string | null;
  donorName: string;
  makerId: string;
  makerName: string;
  amount: string | null;
  receivedOn: string | null;
  method: DonationMethod | null;
  status: Status;
  round: number;
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

export type DonationDetail = DonationRow & {
  financialAccountId: string | null;
  chequeNo: string | null;
  chequeBank: string | null;
  chequeDate: string | null;
  note: string | null;
  seasonKey: string | null;
  seasonLabel: string | null;
  files: DocumentRow[];
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  journalEntryId: string | null;
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};
