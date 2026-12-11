import { randomBytes, randomUUID } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import { can } from "./permissions";
import type { Actor } from "./permissions";

export const LINE_PROVIDER_ID = "line";

const GRANT_TTL_MS = 5 * 60 * 1000;
const INVITE_TTL_MS = 10 * 60 * 1000;
const INVITE_PREFIX = "line-invite:";

function grantId(userId: string): string {
  return `line-link:${userId}`;
}

/** มีแถว LINE หรือไม่ ไม่คืน LINE user id */
export async function lineLinked(tx: Tx, userId: string): Promise<boolean> {
  const row = await tx.authAccount.findFirst({
    where: { userId, providerId: LINE_PROVIDER_ID },
    select: { id: true },
  });
  return row !== null;
}

/**
 * ตรวจรหัสผ่านแล้วออกใบอนุญาตผูก LINE อายุ 5 นาที ใช้ครั้งเดียว
 * ลบใบเก่าของผู้ใช้นี้ก่อนเขียนใบใหม่
 */
export async function prepareLineLink(tx: Tx, userId: string, password: string): Promise<void> {
  const credential = await tx.authAccount.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });
  const hash = credential?.password;
  if (!hash || !(await verifyPassword({ hash, password }))) {
    throw new IdentityError("WRONG_PASSWORD", "The password is not correct");
  }
  if (await lineLinked(tx, userId)) {
    throw new IdentityError("LINE_ALREADY_LINKED", "This user is already linked to LINE");
  }
  const identifier = grantId(userId);
  await tx.verification.deleteMany({ where: { identifier } });
  await tx.verification.create({
    data: { identifier, value: crypto.randomUUID(), expiresAt: new Date(Date.now() + GRANT_TTL_MS) },
  });
}

/** ใช้ใบอนุญาตครั้งเดียว ใบที่หมดอายุหรือไม่มีแล้วถือว่าหมดอายุ */
export async function consumeLineLinkGrant(tx: Tx, userId: string): Promise<void> {
  const grant = await tx.verification.findFirst({
    where: { identifier: grantId(userId), expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  if (!grant) throw new IdentityError("LINE_LINK_EXPIRED", "The LINE link grant has expired");
  await tx.verification.delete({ where: { id: grant.id } });
}

/** ผู้ดูแลระบบปลด LINE รหัสผ่านยังอยู่ เซสชันของผู้ใช้นั้นถูกยกเลิกทั้งหมด */
export async function unlinkLine(tx: Tx, by: Actor, userId: string, reason: string): Promise<void> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may unlink LINE");
  }
  if (reason.trim().length === 0) {
    throw new IdentityError("REASON_REQUIRED", "A reason is required to unlink LINE");
  }
  if (!(await tx.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    throw new IdentityError("USER_NOT_FOUND", `User ${userId} not found`);
  }
  const linked = await tx.authAccount.findFirst({
    where: { userId, providerId: LINE_PROVIDER_ID },
    select: { id: true, accountId: true },
  });
  if (!linked) throw new IdentityError("LINE_NOT_LINKED", "This user has no LINE link");

  await tx.authAccount.delete({ where: { id: linked.id } });
  await tx.session.deleteMany({ where: { userId } });
  await tx.user.update({ where: { id: userId }, data: { image: null, lineDisplayName: null } });
  await record(tx, {
    actorId: by.id,
    entityType: "user",
    entityId: userId,
    action: "unlink_line",
    before: { lineUserId: linked.accountId },
    after: { lineUserId: null },
    reason,
  });
}

/** บันทึกการผูกที่สำเร็จ เก็บเฉพาะ LINE user id */
export async function auditLineLink(tx: Tx, userId: string, lineUserId: string): Promise<void> {
  await record(tx, {
    actorId: userId,
    entityType: "user",
    entityId: userId,
    action: "link_line",
    after: { lineUserId },
  });
}

export type LineLinkInvite = {
  userId: string;
  actorId: string;
  reason: string;
  verifier: string;
};

type InvitePayload = LineLinkInvite;

function inviteId(token: string): string {
  return `${INVITE_PREFIX}${token}`;
}

function parseInvite(value: string): InvitePayload | null {
  try {
    const parsed = JSON.parse(value) as Partial<InvitePayload>;
    if (!parsed.userId || !parsed.actorId || !parsed.reason || !parsed.verifier) return null;
    return { userId: parsed.userId, actorId: parsed.actorId, reason: parsed.reason, verifier: parsed.verifier };
  } catch {
    return null;
  }
}

/** ผู้ดูแลออกคำเชิญให้เจ้าหน้าที่ยืนยันไลน์เอง อายุ 10 นาที คำเชิญเก่าของผู้ใช้นี้ถูกแทนที่ */
export async function issueLineLinkInvite(
  tx: Tx,
  by: Actor,
  userId: string,
  reason: string,
): Promise<{ token: string; expiresAt: Date }> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may invite a LINE link");
  }
  if (reason.trim().length === 0) {
    throw new IdentityError("REASON_REQUIRED", "A reason is required to invite a LINE link");
  }
  if (!(await tx.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    throw new IdentityError("USER_NOT_FOUND", `User ${userId} not found`);
  }
  if (await lineLinked(tx, userId)) {
    throw new IdentityError("LINE_ALREADY_LINKED", "This user is already linked to LINE");
  }
  const previous = await tx.verification.findMany({
    where: { identifier: { startsWith: INVITE_PREFIX } },
    select: { id: true, value: true },
  });
  const stale = previous.filter((row) => parseInvite(row.value)?.userId === userId).map((row) => row.id);
  if (stale.length > 0) await tx.verification.deleteMany({ where: { id: { in: stale } } });

  const token = randomUUID();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const payload: InvitePayload = {
    userId,
    actorId: by.id,
    reason: reason.trim(),
    verifier: randomBytes(32).toString("base64url"),
  };
  await tx.verification.create({
    data: { identifier: inviteId(token), value: JSON.stringify(payload), expiresAt },
  });
  return { token, expiresAt };
}

/** อ่านคำเชิญที่ยังไม่หมดอายุ ไม่ลบแถว */
export async function readLineLinkInvite(tx: Tx, token: string): Promise<LineLinkInvite> {
  const row = await tx.verification.findFirst({
    where: { identifier: inviteId(token), expiresAt: { gt: new Date() } },
    select: { value: true },
  });
  const invite = row ? parseInvite(row.value) : null;
  if (!invite) throw new IdentityError("LINE_LINK_EXPIRED", "The LINE link invite has expired");
  return invite;
}

/** เขียนทับรูปและชื่อที่แสดงใน LINE หรือล้างค่าที่ LINE ไม่ส่งมา */
export async function saveLinePicture(
  tx: Tx,
  userId: string,
  picture: string | null,
  displayName: string | null = null,
): Promise<void> {
  await tx.user.update({ where: { id: userId }, data: { image: picture, lineDisplayName: displayName } });
}

/** ผูกไลน์จากคำเชิญครั้งเดียว ไม่สร้างเซสชัน และไม่เก็บโทเคนของไลน์ */
export async function completeLineLinkInvite(
  tx: Tx,
  token: string,
  lineUserId: string,
  picture: string | null = null,
  displayName: string | null = null,
): Promise<void> {
  const row = await tx.verification.findFirst({
    where: { identifier: inviteId(token), expiresAt: { gt: new Date() } },
    select: { id: true, value: true },
  });
  const invite = row ? parseInvite(row.value) : null;
  if (!row || !invite) throw new IdentityError("LINE_LINK_EXPIRED", "The LINE link invite has expired");
  if (await lineLinked(tx, invite.userId)) {
    throw new IdentityError("LINE_ALREADY_LINKED", "This user is already linked to LINE");
  }
  const taken = await tx.authAccount.findFirst({
    where: { providerId: LINE_PROVIDER_ID, accountId: lineUserId },
    select: { id: true },
  });
  if (taken) throw new IdentityError("LINE_TAKEN", "This LINE account is already linked to someone else");

  await tx.authAccount.create({
    data: {
      userId: invite.userId,
      accountId: lineUserId,
      providerId: LINE_PROVIDER_ID,
      accessToken: null,
      refreshToken: null,
      idToken: null,
    },
  });
  await tx.verification.delete({ where: { id: row.id } });
  await saveLinePicture(tx, invite.userId, picture, displayName);
  await record(tx, {
    actorId: invite.actorId,
    entityType: "user",
    entityId: invite.userId,
    action: "link_line",
    after: { lineUserId },
    reason: invite.reason,
  });
}
