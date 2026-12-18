import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { assertCanSee, assertMaker, clean, pageOf } from "./access";
import { parseMemberCode } from "./code";
import { MemberError } from "./errors";
import { activeHolders } from "./holders";
import { approval } from "@/modules/approval";
import { numberMeaning, numberMeaningLong } from "./meaning";
import { MAX_LOCK_RANGE, MAX_NUMBER, MEMBER_CODE_SALE, NUMBERS_PER_PAGE, PAGE_SIZE } from "./types";
import type {
  CodeRow,
  CodeStatus,
  NumberCell,
  NumberStatus,
  NumberTable,
  PublicNumberCell,
  PublicNumberStatus,
  PublicNumberTable,
} from "./types";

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

/** ล็อกเลขไว้ประมูลเป็นช่วง (หรือเลขเดียวเมื่อไม่ใส่ to) เลขที่ขายแล้วหรือล็อกอยู่แล้วข้ามไป ไม่ถือเป็นข้อผิดพลาด */
export async function lockNumbers(
  tx: Tx,
  by: Actor,
  i: { from: number; to?: number; note?: string },
): Promise<{ locked: number; skipped: number }> {
  if (!can(by, "treasury.manage")) throw new MemberError("FORBIDDEN", "Only a finance administrator may lock numbers");
  const to = i.to ?? i.from;
  for (const value of [i.from, to]) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_NUMBER) throw new MemberError("CODE_INVALID", "Numbers must be whole numbers from 1 to 99999999", ["code"]);
  }
  if (to < i.from) throw new MemberError("INVALID", "The last number must not be below the first", ["code"]);
  if (to - i.from + 1 > MAX_LOCK_RANGE) throw new MemberError("INVALID", `Lock at most ${MAX_LOCK_RANGE} numbers at a time`, ["code"]);
  let locked = 0;
  let skipped = 0;
  for (let n = i.from; n <= to; n += 1) {
    const code = await findOrCreate(tx, by, String(n));
    const row = await tx.memberCode.findUnique({ where: { id: code.id }, select: { locked: true } });
    const sold = (await activeHolders(tx, { codeIds: [code.id] })).length > 0;
    if (row?.locked || sold) {
      skipped += 1;
      continue;
    }
    await setLocked(tx, by, code.id, { locked: true, ...(i.note ? { note: i.note } : {}) });
    locked += 1;
  }
  return { locked, skipped };
}

const PLAIN_NUMBER = /^[1-9][0-9]*$/;

/**
 * ตารางเลข: เรียงเลข 1 ถึงเลขที่ใหญ่ที่สุดที่มีรายการ ช่องที่ไม่มีรายการคือว่าง
 * "มีรายการ" คือจำหน่ายแล้ว (Post แล้วและยังไม่ถูกกลับรายการ) รอตรวจ (ร่างหรือรออนุมัติ) หรือล็อกไว้ประมูล
 */
export async function numbers(tx: Tx, actor: Actor, f: { page?: number; status?: NumberStatus[] } = {}): Promise<NumberTable> {
  assertCanSee(actor, "Member code");
  const all = await tx.memberCode.findMany({ select: { id: true, code: true, locked: true, lockNote: true } });
  const holders = await activeHolders(tx, { codeIds: all.map((c) => c.id) });
  const soldBy = new Map(holders.map((h) => [h.codeId, h]));
  const open = await tx.memberCodeSale.findMany({
    where: { postedAt: null, codeId: { not: null } },
    select: { id: true, codeId: true, member: { select: { name: true } } },
  });
  const states = await approval.statusOfMany(tx, MEMBER_CODE_SALE, open.map((s) => s.id));
  const pendingBy = new Map(
    open.flatMap((s) => {
      const status = states.get(s.id)?.status;
      return s.codeId && status && status !== "rejected" && status !== "cancelled" ? [[s.codeId, s] as const] : [];
    }),
  );
  const memberIds = holders.map((h) => h.memberId);
  const names = new Map(
    (await tx.member.findMany({ where: { id: { in: memberIds } }, select: { id: true, name: true } })).map((m) => [m.id, m.name]),
  );

  const used: (Omit<NumberCell, "number"> & { numeric: number | null })[] = [];
  for (const c of all) {
    const sold = soldBy.get(c.id);
    const pending = pendingBy.get(c.id);
    const status: NumberStatus = sold ? "sold" : pending ? "pending" : c.locked ? "locked" : "available";
    if (status === "available") continue;
    used.push({
      numeric: PLAIN_NUMBER.test(c.code) ? Number(c.code) : null,
      code: c.code,
      status,
      codeId: c.id,
      saleId: sold?.saleId ?? pending?.id ?? null,
      memberName: sold ? (names.get(sold.memberId) ?? null) : (pending?.member?.name ?? null),
      lockNote: status === "locked" ? c.lockNote : null,
    });
  }
  const plain = new Map(used.flatMap((u) => (u.numeric === null ? [] : [[u.numeric, u] as const])));
  const max = plain.size === 0 ? 0 : Math.max(...plain.keys());
  const pages = Math.max(1, Math.ceil(max / NUMBERS_PER_PAGE));
  const page = Math.min(pageOf(f.page), pages);
  const first = (page - 1) * NUMBERS_PER_PAGE + 1;
  const cells: NumberCell[] = [];
  for (let n = first; n <= Math.min(max, first + NUMBERS_PER_PAGE - 1); n += 1) {
    const found = plain.get(n);
    cells.push(
      found
        ? { number: n, code: found.code, status: found.status, codeId: found.codeId, saleId: found.saleId, memberName: found.memberName, lockNote: found.lockNote }
        : { number: n, code: String(n), status: "available", codeId: null, saleId: null, memberName: null, lockNote: null },
    );
  }
  const counts = { sold: 0, pending: 0, locked: 0, free: 0 };
  for (const u of plain.values()) if (u.status !== "available") counts[u.status] += 1;
  counts.free = max - counts.sold - counts.pending - counts.locked;
  const specials = used
    .filter((u) => u.numeric === null)
    .map((u) => ({
      code: u.code,
      status: u.status,
      codeId: u.codeId,
      saleId: u.saleId,
      memberName: u.memberName,
      lockNote: u.lockNote,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  const picked = [...new Set(f.status ?? [])];
  if (picked.length > 0) {
    const want = new Set(picked);
    const matched: NumberCell[] = [...plain.values()]
      .filter((item) => item.numeric !== null && want.has(item.status))
      .map((item) => ({
        number: item.numeric as number,
        code: item.code,
        status: item.status,
        codeId: item.codeId,
        saleId: item.saleId,
        memberName: item.memberName,
        lockNote: item.lockNote,
      }));
    if (want.has("available")) {
      for (let n = 1; n <= max; n += 1) {
        if (!plain.has(n)) {
          matched.push({ number: n, code: String(n), status: "available", codeId: null, saleId: null, memberName: null, lockNote: null });
        }
      }
    }
    matched.sort((a, b) => a.number - b.number);
    const filteredPages = Math.max(1, Math.ceil(matched.length / NUMBERS_PER_PAGE));
    const filteredPage = Math.min(pageOf(f.page), filteredPages);
    const from = (filteredPage - 1) * NUMBERS_PER_PAGE;
    return {
      max,
      page: filteredPage,
      pages: filteredPages,
      cells: matched.slice(from, from + NUMBERS_PER_PAGE),
      counts,
      specials: specials.filter((item) => want.has(item.status)),
    };
  }
  return { max, page, pages, cells, counts, specials };
}

/**
 * ตารางเลขสำหรับเว็บสาธารณะ: ไม่ต้องล็อกอิน ไม่ส่งชื่อสมาชิกหรือ id ภายใน
 * รวมรายการที่อยู่ระหว่างรอตรวจสอบเป็น "ลงทะเบียนแล้ว" เพื่อให้เหลือ 3 สถานะ (ลงทะเบียนแล้ว, ใช้ในการประมูล, ว่าง)
 */
export async function publicNumbers(
  tx: Tx,
  f: { page?: number; status?: PublicNumberStatus[] } = {},
): Promise<PublicNumberTable> {
  const [all, customRows] = await Promise.all([
    tx.memberCode.findMany({ select: { id: true, code: true, locked: true } }),
    tx.memberNumberMeaning.findMany({ select: { code: true, shortText: true, longText: true } }),
  ]);
  const holders = await activeHolders(tx, { codeIds: all.map((c) => c.id) });
  const soldIds = new Set(holders.map((h) => h.codeId));
  const soldAuctionIds = new Set(holders.filter((h) => h.fromAuction).map((h) => h.codeId));
  const open = await tx.memberCodeSale.findMany({
    where: { postedAt: null, codeId: { not: null } },
    select: { id: true, codeId: true, fromAuction: true },
  });
  const states = await approval.statusOfMany(tx, MEMBER_CODE_SALE, open.map((s) => s.id));
  const pendingIds = new Set<string>();
  const pendingAuctionIds = new Set<string>();
  for (const s of open) {
    const status = states.get(s.id)?.status;
    if (s.codeId && status && status !== "rejected" && status !== "cancelled") {
      pendingIds.add(s.codeId);
      if (s.fromAuction) pendingAuctionIds.add(s.codeId);
    }
  }

  const plain = new Map<number, { status: PublicNumberStatus; auction: boolean }>();
  for (const c of all) {
    if (!PLAIN_NUMBER.test(c.code)) continue;
    const isSold = soldIds.has(c.id) || pendingIds.has(c.id);
    if (isSold) {
      plain.set(Number(c.code), { status: "sold", auction: soldAuctionIds.has(c.id) || pendingAuctionIds.has(c.id) });
    } else if (c.locked) {
      plain.set(Number(c.code), { status: "locked", auction: true });
    }
  }

  const max = plain.size === 0 ? 0 : Math.max(...plain.keys());
  const counts = { sold: 0, locked: 0, free: 0 };
  for (const entry of plain.values()) {
    if (entry.status === "sold") counts.sold += 1;
    else if (entry.status === "locked") counts.locked += 1;
  }
  counts.free = max - counts.sold - counts.locked;

  const customByCode = new Map(customRows.map((row) => [row.code, row]));
  const cellOf = (n: number, status: PublicNumberStatus, auction: boolean): PublicNumberCell => {
    const code = String(n);
    const custom = customByCode.get(code);
    return {
      number: n,
      code,
      status,
      auction,
      shortMeaning: custom?.shortText ?? numberMeaning(code),
      longMeaning: custom?.longText ?? numberMeaningLong(code),
    };
  };

  const picked = [...new Set(f.status ?? [])];
  if (picked.length === 0) {
    const pages = Math.max(1, Math.ceil(max / NUMBERS_PER_PAGE));
    const page = Math.min(pageOf(f.page), pages);
    const first = (page - 1) * NUMBERS_PER_PAGE + 1;
    const cells: PublicNumberCell[] = [];
    for (let n = first; n <= Math.min(max, first + NUMBERS_PER_PAGE - 1); n += 1) {
      const found = plain.get(n);
      cells.push(cellOf(n, found?.status ?? "available", found?.auction ?? false));
    }
    return { max, page, pages, cells, counts };
  }

  const want = new Set(picked);
  if (!want.has("available")) {
    const matched = [...plain.entries()]
      .filter(([, entry]) => want.has(entry.status))
      .sort(([a], [b]) => a - b);
    const pages = Math.max(1, Math.ceil(matched.length / NUMBERS_PER_PAGE));
    const page = Math.min(pageOf(f.page), pages);
    const from = (page - 1) * NUMBERS_PER_PAGE;
    return {
      max,
      page,
      pages,
      cells: matched.slice(from, from + NUMBERS_PER_PAGE).map(([n, entry]) => cellOf(n, entry.status, entry.auction)),
      counts,
    };
  }

  const total = (want.has("sold") ? counts.sold : 0) + (want.has("locked") ? counts.locked : 0) + counts.free;
  const pages = Math.max(1, Math.ceil(total / NUMBERS_PER_PAGE));
  const page = Math.min(pageOf(f.page), pages);
  const excluded = [...plain.entries()]
    .filter(([, entry]) => !want.has(entry.status))
    .map(([n]) => n)
    .sort((a, b) => a - b);
  const from = (page - 1) * NUMBERS_PER_PAGE;
  let start = from + 1;
  for (const ex of excluded) {
    if (ex <= start) start += 1;
    else break;
  }
  const cells: PublicNumberCell[] = [];
  for (let n = start; n <= max && cells.length < NUMBERS_PER_PAGE; n += 1) {
    const found = plain.get(n);
    const status = found?.status ?? "available";
    if (want.has(status)) cells.push(cellOf(n, status, found?.auction ?? false));
  }
  return { max, page, pages, cells, counts };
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
