import { verifyPassword } from "better-auth/crypto";
import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import { can } from "./permissions";
import type { Actor } from "./permissions";

export const LINE_PROVIDER_ID = "line";

const GRANT_TTL_MS = 5 * 60 * 1000;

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
