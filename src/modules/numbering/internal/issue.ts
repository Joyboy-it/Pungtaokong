import type { Tx } from "@/lib/db";
import { bangkokYear } from "@/lib/time";

export const DOC_TYPES = ["AUC", "SAL", "PAY", "DON", "EXP", "TRF", "RCT", "WOF", "REV", "OPN", "BID", "PTY"] as const;

export type DocType = (typeof DOC_TYPES)[number];

export type IssuedNumber = { number: string; year: number; seq: number };

/**
 * ออกเลขที่เอกสารถัดไปใน transaction เดียวกับผู้เรียก
 * แถวถูก lock จนจบ transaction จึงไม่มีช่องว่างเมื่อทำพร้อมกัน และไม่กินเลขเมื่อย้อนกลับ
 */
export async function next(tx: Tx, docType: DocType, at: Date): Promise<IssuedNumber> {
  const year = bangkokYear(at);
  const rows = await tx.$queryRaw<{ last_seq: number }[]>`
    INSERT INTO doc_counters (doc_type, year, last_seq)
    VALUES (${docType}, ${year}, 1)
    ON CONFLICT (doc_type, year)
    DO UPDATE SET last_seq = doc_counters.last_seq + 1
    RETURNING last_seq
  `;
  const seq = Number(rows[0]?.last_seq);
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`Failed to issue a document number for ${docType}`);
  }
  return { number: `${docType}-${year}-${String(seq).padStart(4, "0")}`, year, seq };
}
