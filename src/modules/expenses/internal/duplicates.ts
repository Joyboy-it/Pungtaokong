import type { Tx } from "@/lib/db";
import { toDb } from "@/lib/money";
import { approval } from "@/modules/approval";
import { toDay } from "./days";
import { totalOf } from "./read";
import type { ExpenseDbRow } from "./read";
import { RECORD_TYPE } from "./types";
import type { ExpenseDuplicate } from "./types";

const norm = (value: string | null): string => (value ?? "").trim().toLowerCase();

/**
 * รายการที่ซ้ำ = เลขที่ใบเสร็จ/ใบแจ้งหนี้ + ผู้รับเงิน + วันที่ + ยอดรวม ตรงกัน (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย)
 * เทียบกับทุกรายการอื่นที่เคยส่งตรวจ (รวมที่ไม่อนุมัติ ยกเลิก และที่กลับรายการแล้ว) ร่างที่ยังไม่เคยส่งไม่นับ
 * เลขที่เอกสารว่างไม่ถูกตรวจ
 */
export async function findDuplicates(tx: Tx, row: ExpenseDbRow): Promise<ExpenseDuplicate[]> {
  const vendorRef = norm(row.vendorRef);
  if (vendorRef === "" || !row.expenseDate || row.lines.length === 0) return [];

  const candidates = await tx.expense.findMany({
    where: { id: { not: row.id }, expenseDate: row.expenseDate, vendorRef: { not: null } },
    include: { lines: true },
  });
  const total = totalOf(row);
  const payee = norm(row.payee);
  const matching = candidates.filter(
    (c) => norm(c.vendorRef) === vendorRef && norm(c.payee) === payee && totalOf(c).eq(total),
  );
  if (matching.length === 0) return [];

  const states = await approval.statusOfMany(tx, RECORD_TYPE, matching.map((c) => c.id));
  return matching.flatMap((c) => {
    const state = states.get(c.id);
    // ยังไม่เคยส่งตรวจ = ร่างรอบแรก หรือยกเลิกตั้งแต่รอบแรก
    if (!state || (state.round === 1 && (state.status === "draft" || state.status === "cancelled"))) return [];
    return [
      {
        id: c.id,
        payee: c.payee,
        vendorRef: c.vendorRef,
        expenseDate: toDay(c.expenseDate),
        total: toDb(totalOf(c)),
        status: state.status,
        docNumber: c.docNumber,
      },
    ];
  });
}
