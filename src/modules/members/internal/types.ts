import type { Status } from "@/modules/approval";
import type { DocumentRow } from "@/modules/documents";

export const MEMBER_CODE_SALE = "member_code_sale";
export const PAGE_SIZE = 10;
export const MAX_FILES = 10;
export const NUMBERS_PER_PAGE = 100;
/** ล็อกไว้ประมูลได้ไม่เกินกี่เลขต่อครั้ง */
export const MAX_LOCK_RANGE = 500;
export const MAX_NUMBER = 99_999_999;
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

/** ช่องในตารางเลข: ว่าง (ไม่มีรายการ) รอตรวจ (ร่างหรือรออนุมัติ) ล็อกไว้ประมูล หรือจำหน่ายแล้ว */
export type NumberStatus = "available" | "pending" | "locked" | "sold";

export type NumberCell = {
  /** รหัสที่เป็นตัวเลขล้วนไม่ขึ้นต้นด้วย 0 จึงเรียงเป็นตารางตามค่าได้ */
  number: number;
  code: string;
  status: NumberStatus;
  codeId: string | null;
  saleId: string | null;
  memberName: string | null;
  lockNote: string | null;
};

export type NumberTable = {
  /** เลขที่ใหญ่ที่สุดที่มีรายการ (ลงทะเบียน รอตรวจ หรือล็อกไว้ประมูล) 0 เมื่อยังไม่มี */
  max: number;
  page: number;
  pages: number;
  cells: NumberCell[];
  counts: { sold: number; pending: number; locked: number; free: number };
  /** รหัสที่ไม่เข้าตาราง เช่น ขึ้นต้นด้วย 0 แสดงแยก เฉพาะที่มีรายการ */
  specials: Omit<NumberCell, "number">[];
};

/** สถานะบนเว็บสาธารณะ: รวมรายการรอตรวจสอบไว้เป็นลงทะเบียนแล้ว และไม่ส่งข้อมูลส่วนบุคคล */
export type PublicNumberStatus = "available" | "sold" | "locked";

export type PublicNumberCell = {
  number: number;
  code: string;
  status: PublicNumberStatus;
  /** true เมื่อเป็นเลขล็อกไว้ประมูล หรือเป็นเลขที่ลงทะเบียนแล้วจากรายการประมูล (คงสีบัตรทอง VIP) */
  auction: boolean;
  shortMeaning: string;
  longMeaning: string;
};

export type PublicNumberTable = {
  max: number;
  page: number;
  pages: number;
  cells: PublicNumberCell[];
  counts: { sold: number; locked: number; free: number };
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
  fromAuction?: boolean;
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
  fromAuction: boolean;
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
