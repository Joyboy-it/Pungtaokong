import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { assertCanSee, assertMaker, clean, pageOf } from "./access";
import { parseMemberCode } from "./code";
import { MemberError } from "./errors";
import { activeHolders } from "./holders";
import { PAGE_SIZE } from "./types";
import type { CodeRow, CodeStatus } from "./types";

const isTaken = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

/** รหัสในตัวเลขล้วนไม่มีข้อมูลส่วนตัว จึงลงตัวเลขใน audit ได้ */
async function insert(tx: Tx, by: Actor, text: string): Promise<{ id: string; code: string }> {
  await tx.$executeRaw`SAVEPOINT member_code_write`;
  try {
    const row = await tx.memberCode.create({ data: { code: text, createdBy: by.id }, select: { id: true, code: true } });
    await tx.$executeRaw`RELEASE SAVEPOINT member_code_write`;
    await record(tx, { actorId: by.id, entityType: "member_code", entityId: row.id, action: "create", after: { code: text } });
    return row;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT member_code_write`;
    if (isTaken(error)) throw new MemberError("CODE_TAKEN", "This code already exists", ["code"]);
    throw error;
  }
}

export async function create(tx: Tx, by: Actor, i: { code: string }): Promise<{ id: string; code: string }> {
  assertMaker(by, "register a member code");
  return insert(tx, by, parseMemberCode(i.code));
}

/** ใช้ตอนขาย: คืนรหัสที่มีอยู่ หรือสร้างให้ถ้ายังไม่มี */
export async function findOrCreate(tx: Tx, by: Actor, input: string): Promise<{ id: string; code: string }> {
  const text = parseMemberCode(input);
  const found = await tx.memberCode.findUnique({ where: { code: text }, select: { id: true, code: true } });
  if (found) return found;
  try {
    return await insert(tx, by, text);
  } catch (error) {
    // มีคนสร้างรหัสนี้ตัดหน้าไปพร้อมกัน ใช้แถวนั้นแล้วให้การตรวจขายตัดสินต่อ
    const raced = await tx.memberCode.findUnique({ where: { code: text }, select: { id: true, code: true } });
    if (raced) return raced;
    throw error;
  }
}

/** ล็อกไว้ประมูลเป็นธงกันขายเท่านั้น ไม่เกี่ยวกับโมดูลประมูล */
export async function setLocked(tx: Tx, by: Actor, id: string, i: { locked: boolean; note?: string }): Promise<void> {
  if (!can(by, "treasury.manage")) throw new MemberError("FORBIDDEN", "Only a finance administrator may lock or unlock a code");
  const row = await tx.memberCode.findUnique({ where: { id }, select: { locked: true } });
  if (!row) throw new MemberError("NOT_FOUND", `Member code ${id} not found`);
  if (i.locked && (await activeHolders(tx, { codeIds: [id] })).length > 0) {
    throw new MemberError("CODE_TAKEN", "A sold code cannot be locked");
  }
  const note = i.locked ? clean(i.note) : null;
  await tx.memberCode.update({ where: { id }, data: { locked: i.locked, lockNote: note } });
  await record(tx, {
    actorId: by.id,
    entityType: "member_code",
    entityId: id,
    action: i.locked ? "lock" : "unlock",
    before: { locked: row.locked },
    after: { locked: i.locked },
    ...(note ? { reason: note } : {}),
  });
}

/** รหัสที่ว่างรอจำหน่าย (ไม่ล็อก ไม่ถูกขาย) ใช้เป็นตัวเลือกในฟอร์มจำหน่ายรหัส */
export async function available(tx: Tx, actor: Actor): Promise<string[]> {
  assertCanSee(actor, "Member code");
  const open = await tx.memberCode.findMany({ where: { locked: false }, select: { id: true, code: true } });
  const sold = new Set((await activeHolders(tx, { codeIds: open.map((c) => c.id) })).map((h) => h.codeId));
  return open
    .filter((c) => !sold.has(c.id))
    .map((c) => c.code)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }) || a.localeCompare(b));
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { q?: string; status?: CodeStatus; page?: number } = {},
): Promise<{ rows: CodeRow[]; total: number; counts: Record<CodeStatus | "all", number> }> {
  assertCanSee(actor, "Member code");
  const q = clean(f.q);
  const all = await tx.memberCode.findMany({ where: q ? { code: { contains: q } } : {} });
  const holders = await activeHolders(tx, { codeIds: all.map((c) => c.id) });
  const holderOf = new Map(holders.map((h) => [h.codeId, h.memberId]));
  const members = await tx.member.findMany({ where: { id: { in: holders.map((h) => h.memberId) } }, select: { id: true, name: true } });
  const nameOf = new Map(members.map((m) => [m.id, m.name]));

  const rows: CodeRow[] = all
    .map((c) => {
      const memberId = holderOf.get(c.id) ?? null;
      const status: CodeStatus = memberId ? "sold" : c.locked ? "locked" : "available";
      return { id: c.id, code: c.code, status, lockNote: c.lockNote, memberId, memberName: memberId ? (nameOf.get(memberId) ?? null) : null, createdAt: c.createdAt };
    })
    .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }) || a.code.localeCompare(b.code));

  const counts = { all: rows.length, available: 0, locked: 0, sold: 0 };
  for (const row of rows) counts[row.status] += 1;
  const filtered = f.status ? rows.filter((r) => r.status === f.status) : rows;
  const page = pageOf(f.page);
  return { rows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: filtered.length, counts };
}
