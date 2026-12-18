export const PAGE_SIZE = 10;
/** ชื่อคงที่หลังล้างข้อมูลส่วนตัว ใช้ทั้งผู้ประมูลและผู้บริจาค */
export const ANONYMIZED_NAME = "ผู้ประมูลที่ลบข้อมูลแล้ว";

export type PartyKind = "person" | "company";
export type PartyRoleFilter = "bidder" | "donor" | "both" | "none";
export type PartySort = "newest" | "name" | "code";

export type PartyCounts = {
  all: number;
  person: number;
  company: number;
  bidder: number;
  donor: number;
  unused: number;
};

export type PartyInput = {
  kind: PartyKind;
  name: string;
  phone?: string;
  address?: string;
  note?: string;
};

export type PartyRow = {
  id: string;
  code: string;
  kind: PartyKind;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  anonymized: boolean;
  /** มีอย่างน้อยหนึ่งยอดขายประมูล */
  bidder: boolean;
  /** มีอย่างน้อยหนึ่งรายการบริจาค */
  donor: boolean;
  salesCount: number;
  donationsCount: number;
  createdAt: Date;
};

/** ชื่อที่แสดงบนรายการที่ลงบัญชีแล้ว ถ้ายังไม่มีชื่อที่คัดลอกไว้ใช้ชื่อปัจจุบัน */
export function nameOnRecord(postedAt: Date | null, snapshot: string | null, live: string): string {
  return postedAt && snapshot ? snapshot : live;
}
