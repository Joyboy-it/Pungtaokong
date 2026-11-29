import type { Status } from "@/modules/approval";
import type { DocumentRow } from "@/modules/documents";

export const PAGE_SIZE = 10;

/** ครบกำหนดชำระเริ่มต้น = วันประมูล + 14 วัน (ค่าคงที่ ไม่มีหน้าตั้งค่า) */
export const DEFAULT_DUE_DAYS = 14;

/** ชนิดรายการ = recordType ของ approval = sourceType ของ reversals */
export const SALE = "auction_sale";
export const PAYMENT = "auction_payment";
export const CLEARING = "cheque_clearing";
export const WRITE_OFF = "auction_write_off";

export const ANONYMIZED_NAME = "ผู้ประมูลที่ลบข้อมูลแล้ว";
export const UNKNOWN_NAME = "ไม่ทราบชื่อ";

export type EventInput = { name: string; heldOn: string; place?: string; responsible?: string; note?: string };

export type EventRow = {
  id: string;
  docNumber: string;
  name: string;
  heldOn: string;
  place: string | null;
  responsible: string | null;
  note: string | null;
  createdBy: string;
  createdAt: Date;
};
export type EventDetail = EventRow;

export type EventSummary = {
  salesTotal: string;
  paidTotal: string;
  writtenOffTotal: string;
  outstanding: string;
  saleCount: number;
};

export type SaleKind = "sale" | "opening";
export type Settlement = "cash" | "installment";
export type SaleAction = "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
export type SaleItemInput = { productId: string; price: string; quantity: number; note?: string };
export type SaleDraftPatch = {
  items?: SaleItemInput[];
  dueOn?: string;
  note?: string;
  settlement?: Settlement;
  cashAccountId?: string | null;
};
export type OpeningSaleInput = { bidderId: string; amount: string; asOf: string; dueOn: string; note?: string };

export type SaleRow = {
  id: string;
  kind: SaleKind;
  docNumber: string | null;
  makerId: string;
  makerName: string;
  eventId: string | null;
  eventName: string | null;
  bidderId: string;
  bidderCode: string;
  bidderName: string;
  dueOn: string;
  total: string;
  settlement: Settlement | null;
  seasonKey: string | null;
  status: Status;
  round: number;
  createdAt: Date;
  postedAt: Date | null;
};

export type SaleDetail = SaleRow & {
  asOf: string | null;
  /** วันที่ลงสมุดรายวัน: วันประมูล (ยอดขายปกติ) หรือวันยกมา */
  occurredOn: string | null;
  note: string | null;
  settlement: Settlement | null;
  cashAccountId: string | null;
  cashPaymentId: string | null;
  seasonKey: string | null;
  seasonLabel: string | null;
  items: {
    id: string;
    productId: string | null;
    description: string;
    location: string | null;
    unit: string | null;
    note: string | null;
    quantity: number;
    price: string;
    cost: string;
    lineTotal: string;
  }[];
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  journalEntryId: string | null;
  paid: string;
  writtenOff: string;
  outstanding: string;
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};

export const MAX_FILES = 10;

export type PaymentMethod = "cash" | "transfer" | "cheque";
export type PaymentAction = "submit" | "review" | "sendBack" | "reject";
export type PaymentDraftPatch = {
  amount?: string;
  paidOn?: string;
  method?: PaymentMethod;
  financialAccountId?: string;
  chequeNo?: string;
  chequeBank?: string;
  chequeDate?: string;
  note?: string;
};

export type PaymentRow = {
  id: string;
  saleId: string;
  saleDocNumber: string | null;
  bidderName: string;
  makerId: string;
  makerName: string;
  amount: string | null;
  paidOn: string | null;
  method: PaymentMethod | null;
  status: Status;
  round: number;
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

export type PaymentDetail = PaymentRow & {
  financialAccountId: string | null;
  chequeNo: string | null;
  chequeBank: string | null;
  chequeDate: string | null;
  note: string | null;
  files: DocumentRow[];
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  journalEntryId: string | null;
  /** กลับรายการแล้ว (ไม่นับเป็นเงินรับอีกต่อไป) */
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};

export type AgingBucket = "not_due" | "d1_7" | "d8_15" | "d16_30" | "d31_60" | "over_60";
export const AGING_BUCKETS: readonly AgingBucket[] = ["not_due", "d1_7", "d8_15", "d16_30", "d31_60", "over_60"];

export type ReceivableRow = {
  saleId: string;
  kind: SaleKind;
  docNumber: string | null;
  bidderId: string;
  bidderName: string;
  eventName: string | null;
  dueOn: string;
  outstanding: string;
  daysOverdue: number;
  bucket: AgingBucket;
  /** บันทึกการติดตามล่าสุด null = ยังไม่เคยติดตาม */
  lastFollowUp: { promisedOn: string | null; assignee: string | null; createdAt: Date } | null;
};

export type FollowUpInput = { saleId: string; note: string; promisedOn?: string; assignee?: string };
export type FollowUpRow = {
  id: string;
  note: string;
  promisedOn: string | null;
  assignee: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
};

export type WriteOffAction = "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
export type WriteOffInput = { saleId: string; amount: string; reason: string };

export type WriteOffRow = {
  id: string;
  saleId: string;
  saleDocNumber: string | null;
  bidderName: string;
  amount: string;
  reason: string;
  makerId: string;
  makerName: string;
  status: Status;
  round: number;
  docNumber: string | null;
  createdAt: Date;
  postedAt: Date | null;
};

export type WriteOffDetail = WriteOffRow & {
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  journalEntryId: string | null;
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};

export type ChequeRow = {
  id: string;
  chequeNo: string;
  bank: string;
  chequeDate: string;
  amount: string;
  paymentId: string;
  paymentDocNumber: string | null;
  saleId: string;
  bidderName: string;
  /** หน้ารายการต้นทางของเช็ค (รับชำระประมูลหรือบริจาค) */
  sourceHref: string;
};

export type ClearingAction = "submit" | "review" | "sendBack" | "reject";

export type ClearingDetail = {
  id: string;
  chequeId: string;
  chequeNo: string;
  bank: string;
  amount: string;
  paymentId: string;
  financialAccountId: string;
  clearedOn: string;
  makerId: string;
  makerName: string;
  status: Status;
  round: number;
  journalEntryId: string | null;
  createdAt: Date;
  postedAt: Date | null;
  history: { round: number; action: string; actorId: string; actorName: string; reason: string | null; at: Date }[];
  reversed: boolean;
  reversal: { id: string; status: Status; reason: string; docNumber: string | null } | null;
};

export type ProductStatus = "active" | "inactive";
export type ProductInput = {
  code: string;
  name: string;
  location?: string;
  salePrice: string;
  cost?: string;
  stockQty?: number;
  unit?: string;
  status?: ProductStatus;
  note?: string;
};
export type ProductRow = {
  id: string;
  code: string;
  name: string;
  location: string | null;
  salePrice: string;
  cost: string;
  stockQty: number;
  unit: string;
  status: ProductStatus;
  note: string | null;
};

export type BidderKind = "person" | "company";
export type BidderInput = { kind: BidderKind; name: string; phone?: string };

export type BidderRow = {
  id: string;
  code: string;
  kind: BidderKind;
  name: string;
  phone: string | null;
  anonymized: boolean;
  createdAt: Date;
};
