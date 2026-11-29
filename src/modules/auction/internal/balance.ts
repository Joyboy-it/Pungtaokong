import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { sumMoney } from "@/lib/money";
import { reversals } from "@/modules/reversals";
import { AuctionError } from "./errors";
import { CLEARING, PAYMENT, SALE, WRITE_OFF } from "./types";

export type SaleFigures = {
  /** ยอดขายทั้งหมด (ยอดยกมา หรือผลรวมรายการสินค้า) */
  total: Decimal;
  /** รับชำระที่ Post แล้วและไม่ถูกกลับรายการ */
  paid: Decimal;
  /** หนี้สูญที่ Post แล้วและไม่ถูกกลับรายการ */
  writtenOff: Decimal;
  /** ยอดค้าง = ยอดขาย − รับชำระ − หนี้สูญ ไม่เก็บเป็นคอลัมน์ คำนวณทุกครั้ง */
  outstanding: Decimal;
  posted: boolean;
  reversed: boolean;
};

const dec = (value: { toString(): string }) => new Decimal(value.toString());

/** ยอดบรรทัด = ราคาต่อหน่วย × จำนวน (จำนวนเดิมที่ไม่มีคอลัมน์ถือเป็น 1) */
export function lineAmount(price: { toString(): string }, quantity: number): Decimal {
  return dec(price).mul(quantity);
}

/** สถานะการกลับรายการของรายการหนึ่ง: ยังไม่มี / มีคำขอที่ยังเปิดอยู่ / กลับรายการแล้ว */
export async function reversalState(tx: Tx, sourceType: string, sourceId: string): Promise<"none" | "pending" | "reversed"> {
  const rows = await reversals.list(tx, { sourceType, sourceId });
  if (rows.some((r) => r.postedAt !== null)) return "reversed";
  if (rows.some((r) => r.status !== "rejected" && r.status !== "cancelled")) return "pending";
  return "none";
}

/** ยอดขายต้องไม่ถูกกลับรายการ และไม่มีคำขอกลับรายการที่ยังเปิดอยู่ ก่อนรับชำระหรือตัดหนี้สูญ */
export async function assertSaleOpen(tx: Tx, saleId: string): Promise<void> {
  const state = await reversalState(tx, SALE, saleId);
  if (state === "reversed") throw new AuctionError("SALE_REVERSED", "The sale has been reversed");
  if (state === "pending") throw new AuctionError("REVERSAL_PENDING", "A reversal of the sale is awaiting approval");
}

/** การเรียกเก็บเช็คที่ใช้งานอยู่ (Post แล้วและไม่ถูกกลับรายการ) คืนรหัสการเรียกเก็บ หรือ null */
export async function activeClearingOf(tx: Tx, chequeId: string): Promise<string | null> {
  const clearings = await tx.chequeClearing.findMany({
    where: { chequeId, postedAt: { not: null } },
    select: { id: true },
  });
  if (clearings.length === 0) return null;
  const reversed = await tx.reversal.findMany({
    where: { sourceType: CLEARING, sourceId: { in: clearings.map((c) => c.id) }, postedAt: { not: null } },
    select: { sourceId: true },
  });
  const gone = new Set(reversed.map((r) => r.sourceId));
  return clearings.find((c) => !gone.has(c.id))?.id ?? null;
}

/**
 * ตัวเลขของยอดขายแต่ละใบ: นับเฉพาะรับชำระและหนี้สูญที่ "ใช้งานอยู่" (Post แล้วและไม่ถูกกลับรายการ)
 * สูตรนี้เป็นที่เดียวของระบบ ทุกที่ที่ต้องการยอดค้างต้องเรียกจากที่นี่
 */
export async function figuresOf(tx: Tx, saleIds: string[]): Promise<Map<string, SaleFigures>> {
  const result = new Map<string, SaleFigures>();
  if (saleIds.length === 0) return result;

  const [sales, payments, writeOffs] = await Promise.all([
    tx.auctionSale.findMany({
      where: { id: { in: saleIds } },
      select: { id: true, kind: true, openingAmount: true, postedAt: true, items: { select: { price: true, quantity: true } } },
    }),
    tx.auctionPayment.findMany({
      where: { saleId: { in: saleIds }, postedAt: { not: null } },
      select: { id: true, saleId: true, amount: true },
    }),
    tx.auctionWriteOff.findMany({
      where: { saleId: { in: saleIds }, postedAt: { not: null } },
      select: { id: true, saleId: true, amount: true },
    }),
  ]);

  const reversals = await tx.reversal.findMany({
    where: {
      postedAt: { not: null },
      OR: [
        { sourceType: SALE, sourceId: { in: saleIds } },
        { sourceType: PAYMENT, sourceId: { in: payments.map((p) => p.id) } },
        { sourceType: WRITE_OFF, sourceId: { in: writeOffs.map((w) => w.id) } },
      ],
    },
    select: { sourceType: true, sourceId: true },
  });
  const reversed = new Set(reversals.map((r) => `${r.sourceType}:${r.sourceId}`));

  for (const sale of sales) {
    const total =
      sale.kind === "opening" ? dec(sale.openingAmount ?? 0) : sumMoney(sale.items.map((item) => lineAmount(item.price, item.quantity)));
    const paid = sumMoney(
      payments.filter((p) => p.saleId === sale.id && !reversed.has(`${PAYMENT}:${p.id}`)).map((p) => dec(p.amount ?? 0)),
    );
    const writtenOff = sumMoney(
      writeOffs.filter((w) => w.saleId === sale.id && !reversed.has(`${WRITE_OFF}:${w.id}`)).map((w) => dec(w.amount)),
    );
    result.set(sale.id, {
      total,
      paid,
      writtenOff,
      outstanding: total.minus(paid).minus(writtenOff),
      posted: sale.postedAt !== null,
      reversed: reversed.has(`${SALE}:${sale.id}`),
    });
  }
  return result;
}
