import type { Tx } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";

export const AUCTION_RECORD_TYPES = ["auction_sale", "auction_payment", "cheque_clearing", "auction_write_off"] as const;

export type AuctionRecordType = (typeof AUCTION_RECORD_TYPES)[number];

export const isAuctionRecord = (type: string): type is AuctionRecordType => (AUCTION_RECORD_TYPES as readonly string[]).includes(type);

/** หน้ารายละเอียดของรายการประมูลแต่ละชนิด ใช้ร่วมกันระหว่างคิวงานและหน้าอื่น */
export const auctionHref = (type: AuctionRecordType, id: string): string =>
  ({
    auction_sale: `/app/auction/sales/${id}`,
    auction_payment: `/app/auction/payments/${id}`,
    cheque_clearing: `/app/auction/clearings/${id}`,
    auction_write_off: `/app/auction/write-offs/${id}`,
  })[type];

const TYPE_LABEL: Record<AuctionRecordType, string> = {
  auction_sale: "ยอดขายประมูล",
  auction_payment: "รับชำระประมูล",
  cheque_clearing: "เรียกเก็บเช็ค",
  auction_write_off: "ตัดหนี้สูญ",
};

export const auctionTypeLabel = (type: AuctionRecordType): string => TYPE_LABEL[type];

/**
 * ชื่อและลิงก์ของรายการประมูลสำหรับแสดงในคิวงาน
 * คืน null ถ้าผู้ใช้นี้เปิดดูรายการนั้นไม่ได้หรือไม่พบ (คิวไม่แสดงรายการที่เปิดไม่ได้)
 */
export async function describeAuctionRecord(
  tx: Tx,
  actor: Actor,
  type: AuctionRecordType,
  id: string,
): Promise<{ href: string; title: string; amount: string | null } | null> {
  try {
    const href = auctionHref(type, id);
    switch (type) {
      case "auction_sale": {
        const sale = await auction.sales.get(tx, actor, id);
        return { href, title: `${sale.kind === "opening" ? "ยอดขายยกมา" : "ยอดขาย"} ${sale.bidderName}`, amount: sale.total };
      }
      case "auction_payment": {
        const payment = await auction.payments.get(tx, actor, id);
        return { href, title: `รับชำระ ${payment.bidderName}`, amount: payment.amount };
      }
      case "cheque_clearing": {
        const clearing = await auction.cheques.getClearing(tx, actor, id);
        return { href, title: `เรียกเก็บเช็ค ${clearing.chequeNo} ${clearing.bank}`, amount: clearing.amount };
      }
      case "auction_write_off": {
        const writeOff = await auction.writeOffs.get(tx, actor, id);
        return { href, title: `ตัดหนี้สูญ ${writeOff.bidderName}`, amount: writeOff.amount };
      }
    }
  } catch (error) {
    if (error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) return null;
    throw error;
  }
}
