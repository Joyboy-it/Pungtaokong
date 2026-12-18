import type { Tx } from "@/lib/db";
import { MemberError } from "./errors";
import { MEMBER_CODE_SALE } from "./types";

export type Holder = { saleId: string; memberId: string; codeId: string; fromAuction: boolean };

/**
 * ยอดขายที่ถือรหัสอยู่จริง คือ Post แล้วและยังไม่ถูกกลับรายการ ไม่เก็บสถานะ "ขายแล้ว" เป็นคอลัมน์
 * เพื่อให้การกลับรายการ (กลไกกลาง) คืนรหัสให้เองโดยไม่ต้องมีจุดเกี่ยว
 */
export async function activeHolders(tx: Tx, only: { codeIds?: string[]; memberIds?: string[] } = {}): Promise<Holder[]> {
  const scope = [
    ...(only.codeIds ? [{ codeId: { in: only.codeIds } }] : []),
    ...(only.memberIds ? [{ memberId: { in: only.memberIds } }] : []),
  ];
  const posted = await tx.memberCodeSale.findMany({
    where: { postedAt: { not: null }, ...(scope.length > 0 ? { OR: scope } : {}) },
    select: { id: true, memberId: true, codeId: true, fromAuction: true },
  });
  if (posted.length === 0) return [];
  const reversed = await tx.reversal.findMany({
    where: { sourceType: MEMBER_CODE_SALE, sourceId: { in: posted.map((s) => s.id) }, postedAt: { not: null } },
    select: { sourceId: true },
  });
  const gone = new Set(reversed.map((r) => r.sourceId));
  return posted.flatMap((s) =>
    gone.has(s.id) || s.memberId === null || s.codeId === null
      ? []
      : [{ saleId: s.id, memberId: s.memberId, codeId: s.codeId, fromAuction: s.fromAuction }],
  );
}

/** ล็อกรหัสและสมาชิกตลอด transaction เพื่อไม่ให้ขายรหัสเดียวกันสองใบพร้อมกัน */
export async function lockPair(tx: Tx, codeId: string, memberId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`member_code:${codeId}`}, 0))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`member_holder:${memberId}`}, 0))`;
}

export async function assertCodeSellable(tx: Tx, codeId: string): Promise<void> {
  const code = await tx.memberCode.findUnique({ where: { id: codeId }, select: { locked: true } });
  if (!code) throw new MemberError("NOT_FOUND", `Member code ${codeId} not found`, ["code"]);
  if (code.locked) throw new MemberError("CODE_LOCKED", "This code is locked and cannot be sold", ["code"]);
  if ((await activeHolders(tx, { codeIds: [codeId] })).length > 0) {
    throw new MemberError("CODE_TAKEN", "This code has already been sold", ["code"]);
  }
}

export async function assertMemberHasNoCode(tx: Tx, memberId: string): Promise<void> {
  if ((await activeHolders(tx, { memberIds: [memberId] })).length > 0) {
    throw new MemberError("MEMBER_HAS_CODE", "This member already has a code", ["memberId"]);
  }
}
