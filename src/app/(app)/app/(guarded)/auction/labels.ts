import type { AgingBucket, BidderKind, PaymentMethod } from "@/modules/auction";

export const BIDDER_KINDS: { value: BidderKind; label: string; hint: string }[] = [
  { value: "person", label: "บุคคลธรรมดา", hint: "ผู้ประมูลที่เป็นคน" },
  { value: "company", label: "บริษัทหรือร้านค้า", hint: "นิติบุคคลหรือห้างร้าน" },
];

export const BIDDER_KIND_LABEL: Record<BidderKind, string> = { person: "บุคคลธรรมดา", company: "บริษัทหรือร้านค้า" };

export const PAYMENT_METHODS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "cash", label: "เงินสด", hint: "รับเงินสดเข้าบัญชีเงินสด" },
  { value: "transfer", label: "โอนเงิน", hint: "ต้องแนบสลิปหรือหลักฐานการโอน" },
  { value: "cheque", label: "เช็ค", hint: "ต้องแนบรูปเช็ค พักเงินไว้จนกว่าจะเรียกเก็บ" },
];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { cash: "เงินสด", transfer: "โอนเงิน", cheque: "เช็ค" };

/** ช่วงอายุหนี้ ป้ายต้องมีคำเสมอ ไม่ใช้สีอย่างเดียว */
export const BUCKET_LABEL: Record<AgingBucket, string> = {
  not_due: "ยังไม่ครบกำหนด",
  d1_7: "เกินกำหนด 1–7 วัน",
  d8_15: "เกินกำหนด 8–15 วัน",
  d16_30: "เกินกำหนด 16–30 วัน",
  d31_60: "เกินกำหนด 31–60 วัน",
  over_60: "เกินกำหนดมากกว่า 60 วัน",
};

export const DAY = /^\d{4}-\d{2}-\d{2}$/;
