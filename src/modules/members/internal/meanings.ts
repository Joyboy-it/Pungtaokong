import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { assertCanSee } from "./access";
import { parseMemberCode } from "./code";
import { MemberError } from "./errors";

const SHORT_MAX = 80;
const LONG_MAX = 1000;

export type NumberMeaning = { code: string; shortText: string; longText: string };

function texts(shortText: string, longText: string): { shortText: string; longText: string } {
  const short = shortText.trim();
  const long = longText.trim();
  if (short.length < 1 || short.length > SHORT_MAX || long.length < 1 || long.length > LONG_MAX) {
    throw new MemberError("MEANING_INVALID", "The meaning text is empty or too long", ["shortText", "longText"]);
  }
  return { shortText: short, longText: long };
}

/** คำที่เขียนเองทุกเลข ผู้ที่ดูตารางเลขได้เห็นได้ */
export async function listMeanings(tx: Tx, actor: Actor): Promise<NumberMeaning[]> {
  assertCanSee(actor, "Member number meaning");
  const rows = await tx.memberNumberMeaning.findMany({
    select: { code: true, shortText: true, longText: true },
    orderBy: { code: "asc" },
  });
  return rows.sort((a, b) => Number(a.code) - Number(b.code) || a.code.localeCompare(b.code));
}

/** บันทึกคำสั้นและคำยาวของเลขหนึ่งใบ ทับคำที่ระบบแต่ง เฉพาะผู้ดูแลการเงิน */
export async function saveMeaning(tx: Tx, by: Actor, input: { code: string; shortText: string; longText: string }): Promise<void> {
  if (!can(by, "treasury.manage")) throw new MemberError("FORBIDDEN", "Only a finance administrator may edit a number meaning");
  const code = parseMemberCode(input.code);
  const next = texts(input.shortText, input.longText);
  const existing = await tx.memberNumberMeaning.findUnique({ where: { code }, select: { id: true, shortText: true, longText: true } });
  if (existing) {
    await tx.memberNumberMeaning.update({ where: { id: existing.id }, data: { ...next, updatedBy: by.id } });
    await record(tx, {
      actorId: by.id,
      entityType: "member_number_meaning",
      entityId: existing.id,
      action: "update",
      before: { code, shortText: existing.shortText, longText: existing.longText },
      after: { code, ...next },
    });
    return;
  }
  const created = await tx.memberNumberMeaning.create({ data: { code, ...next, updatedBy: by.id }, select: { id: true } });
  await record(tx, {
    actorId: by.id,
    entityType: "member_number_meaning",
    entityId: created.id,
    action: "create",
    after: { code, ...next },
  });
}

/** ลบคำที่เขียนเอง เลขนั้นกลับไปใช้คำที่ระบบแต่ง เฉพาะผู้ดูแลการเงิน */
export async function clearMeaning(tx: Tx, by: Actor, codeInput: string): Promise<void> {
  if (!can(by, "treasury.manage")) throw new MemberError("FORBIDDEN", "Only a finance administrator may edit a number meaning");
  const code = parseMemberCode(codeInput);
  const existing = await tx.memberNumberMeaning.findUnique({ where: { code }, select: { id: true, shortText: true, longText: true } });
  if (!existing) throw new MemberError("NOT_FOUND", "This number has no custom meaning");
  await tx.memberNumberMeaning.delete({ where: { id: existing.id } });
  await record(tx, {
    actorId: by.id,
    entityType: "member_number_meaning",
    entityId: existing.id,
    action: "delete",
    before: { code, shortText: existing.shortText, longText: existing.longText },
  });
}
