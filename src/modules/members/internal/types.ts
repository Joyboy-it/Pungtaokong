import type { Status } from "@/modules/approval";
import type { DocumentRow } from "@/modules/documents";

export const MEMBER_CODE_SALE = "member_code_sale";
export const PAGE_SIZE = 10;
export const MAX_FILES = 10;
export const UNKNOWN_NAME = "ไม่ทราบชื่อ";

export type SaleMethod = "cash" | "transfer";
export type SaleAction = "submit" | "review" | "sendBack" | "reject";
export type CodeStatus = "available" | "locked" | "sold";

export type MemberInput = { name: string; phone?: string; note?: string };

export type MemberRow = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  hasPhoto: boolean;
  photoVersion: string | null;
  /** รหัสที่ถืออยู่ (ยอดขายที่ Post แล้วและไม่ถูกกลับรายการ) */
  code: string | null;
  codeId: string | null;
  createdAt: Date;
};

export type CodeRow = {
  id: string;
  code: string;
  status: CodeStatus;
  lockNote: string | null;
  memberId: string | null;
  memberName: string | null;
  createdAt: Date;
};

export type SaleDraftPatch = {
  memberId?: string | null;
  /** ข้อมูลสมาชิกจากฟอร์มเดียวกับการขาย ถ้าร่างยังไม่มีสมาชิกจะสร้างให้ ถ้ามีแล้วจะแก้ข้อมูลของสมาชิกคนนั้น */
  member?: Partial<MemberInput>;
  /** ตัวเลขรหัสที่พิมพ์หรือเลือก ถ้ายังไม่มีในทะเบียนจะสร้างให้ ค่าว่างคือเอารหัสออก */
  code?: string | null;
  amount?: string;
  method?: SaleMethod;
  financialAccountId?: string | null;
  note?: string;
};

export type SaleRow = {
  id: string;
  memberId: string | null;
  memberName: string | null;
  codeId: string | null;
  codeText: string | null;
  makerId: string;
  makerName: string;
  amount: string | null;
  receivedOn: string | null;
  method: SaleMethod | null;
  status: Status;
  round: number;
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

export type SaleDetail = SaleRow & {
  financialAccountId: string | null;
  note: string | null;
  memberPhone: string | null;
  memberNote: string | null;
  memberPhotoVersion: string | null;
  files: DocumentRow[];
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  journalEntryId: string | null;
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};
