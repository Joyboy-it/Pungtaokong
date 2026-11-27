export const PAGE_SIZE = 10;

/** ชนิดรายการ = recordType ของ approval = sourceType ของ reversals */
export const SALE = "auction_sale";
export const PAYMENT = "auction_payment";
export const CLEARING = "cheque_clearing";
export const WRITE_OFF = "auction_write_off";

export const ANONYMIZED_NAME = "ผู้ประมูลที่ลบข้อมูลแล้ว";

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
