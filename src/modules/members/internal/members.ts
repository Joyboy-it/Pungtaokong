import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { images } from "@/modules/documents";
import type { Actor } from "@/modules/identity";
import { assertCanSee, assertMaker, clean, pageOf } from "./access";
import { MemberError } from "./errors";
import { activeHolders } from "./holders";
import { PAGE_SIZE } from "./types";
import type { MemberInput, MemberRow } from "./types";

type DbMember = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  photoKey: string | null;
  createdAt: Date;
};

/** ส่วนท้ายของ key (UUID สุ่มของไฟล์) เปลี่ยนทุกครั้งที่อัปโหลดใหม่ จึงใช้เป็นเลขรุ่นของรูปได้ */
export const versionOf = (key: string | null): string | null => (key ? (key.split("/").pop() ?? null) : null);

async function toRows(tx: Tx, rows: DbMember[]): Promise<MemberRow[]> {
  const holders = await activeHolders(tx, { memberIds: rows.map((r) => r.id) });
  const codes = await tx.memberCode.findMany({ where: { id: { in: holders.map((h) => h.codeId) } }, select: { id: true, code: true } });
  const codeById = new Map(codes.map((c) => [c.id, c.code]));
  const holderOf = new Map(holders.map((h) => [h.memberId, h.codeId]));
  return rows.map((row) => {
    const codeId = holderOf.get(row.id) ?? null;
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      note: row.note,
      hasPhoto: row.photoKey !== null,
      photoVersion: versionOf(row.photoKey),
      code: codeId ? (codeById.get(codeId) ?? null) : null,
      codeId,
      createdAt: row.createdAt,
    };
  });
}

function requiredName(value: string | undefined): string {
  const name = clean(value);
  if (name === null) throw new MemberError("INCOMPLETE", "The member needs a name", ["name"]);
  return name;
}

/** ไม่เก็บค่าชื่อ โทรศัพท์ หรือหมายเหตุใน audit เก็บเฉพาะชื่อฟิลด์ */
async function audit(tx: Tx, actorId: string, id: string, action: string, fields: string[]): Promise<void> {
  await record(tx, { actorId, entityType: "member", entityId: id, action, after: { fields } });
}

export async function create(tx: Tx, by: Actor, i: MemberInput): Promise<{ id: string }> {
  assertMaker(by, "register a member");
  const name = requiredName(i.name);
  const phone = clean(i.phone);
  const note = clean(i.note);
  const row = await tx.member.create({ data: { name, phone, note, createdBy: by.id }, select: { id: true } });
  await audit(tx, by.id, row.id, "create", ["name", ...(phone ? ["phone"] : []), ...(note ? ["note"] : [])]);
  return row;
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<MemberInput>): Promise<void> {
  assertMaker(by, "change a member");
  if (!(await tx.member.findUnique({ where: { id }, select: { id: true } }))) throw new MemberError("NOT_FOUND", `Member ${id} not found`);
  const data: { name?: string; phone?: string | null; note?: string | null } = {};
  if (patch.name !== undefined) data.name = requiredName(patch.name);
  if (patch.phone !== undefined) data.phone = clean(patch.phone);
  if (patch.note !== undefined) data.note = clean(patch.note);
  if (Object.keys(data).length === 0) return;
  await tx.member.update({ where: { id }, data });
  await audit(tx, by.id, id, "update", Object.keys(data));
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<MemberRow> {
  assertCanSee(actor, "Member");
  const row = await tx.member.findUnique({ where: { id } });
  if (!row) throw new MemberError("NOT_FOUND", `Member ${id} not found`);
  return (await toRows(tx, [row]))[0] as MemberRow;
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { q?: string; page?: number } = {},
): Promise<{ rows: MemberRow[]; total: number }> {
  assertCanSee(actor, "Member");
  const q = clean(f.q);
  let where = {};
  if (q) {
    const codes = await tx.memberCode.findMany({ where: { code: { contains: q } }, select: { id: true } });
    const holders = await activeHolders(tx, { codeIds: codes.map((c) => c.id) });
    where = {
      OR: [
        { name: { contains: q, mode: "insensitive" as const } },
        { phone: { contains: q } },
        { id: { in: holders.map((h) => h.memberId) } },
      ],
    };
  }
  const [rows, total] = await Promise.all([
    tx.member.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (pageOf(f.page) - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    tx.member.count({ where }),
  ]);
  return { rows: await toRows(tx, rows), total };
}

/** สมาชิกที่ยังไม่มีรหัส ใช้เป็นตัวเลือกในฟอร์มจำหน่ายรหัส */
export async function choices(tx: Tx, actor: Actor): Promise<{ id: string; name: string }[]> {
  assertCanSee(actor, "Member");
  const all = await tx.member.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const held = new Set((await activeHolders(tx, { memberIds: all.map((m) => m.id) })).map((h) => h.memberId));
  return all.filter((m) => !held.has(m.id));
}

/** ลบได้เฉพาะสมาชิกที่ยังไม่มียอดขายรหัสอ้างอิง (รวมร่าง) */
export async function remove(tx: Tx, by: Actor, id: string): Promise<void> {
  assertMaker(by, "delete a member");
  if (!(await tx.member.findUnique({ where: { id }, select: { id: true } }))) throw new MemberError("NOT_FOUND", `Member ${id} not found`);
  if ((await tx.memberCodeSale.count({ where: { memberId: id } })) > 0) {
    throw new MemberError("MEMBER_IN_USE", "This member is used on a code sale and cannot be deleted");
  }
  await tx.member.delete({ where: { id } });
  await audit(tx, by.id, id, "delete", []);
}

export async function setPhoto(tx: Tx, by: Actor, id: string, file: { bytes: Uint8Array }): Promise<{ version: string }> {
  assertMaker(by, "change a member photo");
  const row = await tx.member.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row) throw new MemberError("NOT_FOUND", `Member ${id} not found`);
  const stored = await images.store(file.bytes);
  await tx.member.update({ where: { id }, data: { photoKey: stored.key, photoMime: stored.mime } });
  await record(tx, {
    actorId: by.id,
    entityType: "member",
    entityId: id,
    action: "photo_set",
    before: { photo: row.photoKey ? { mime: row.photoMime } : null },
    after: { photo: { mime: stored.mime, size: file.bytes.byteLength } },
  });
  return { version: versionOf(stored.key) as string };
}

export async function removePhoto(tx: Tx, by: Actor, id: string): Promise<void> {
  assertMaker(by, "remove a member photo");
  const row = await tx.member.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row) throw new MemberError("NOT_FOUND", `Member ${id} not found`);
  if (!row.photoKey) return;
  await tx.member.update({ where: { id }, data: { photoKey: null, photoMime: null } });
  await record(tx, {
    actorId: by.id,
    entityType: "member",
    entityId: id,
    action: "photo_remove",
    before: { photo: { mime: row.photoMime } },
    after: { photo: null },
  });
}

/** รูปที่หน้าจอใช้ (สำเนาย่อ) สิทธิ์เดียวกับการดูทะเบียนสมาชิก ไม่ลง audit เพราะรูปเดียวกันถูกโหลดซ้ำตามทุกหน้าที่แสดงสมาชิก */
export async function openPhoto(tx: Tx, actor: Actor, id: string): Promise<{ mime: string; bytes: Uint8Array }> {
  assertCanSee(actor, "Member");
  const row = await tx.member.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row?.photoKey || !row.photoMime) throw new MemberError("NOT_FOUND", `Member ${id} has no photo`);
  return images.readDisplay(row.photoKey);
}
