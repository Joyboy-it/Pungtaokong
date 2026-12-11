"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { IdentityError, assignRoles, createUser, issueLineLinkInvite, resetPassword, setUsername, unlinkLine } from "@/modules/identity";
import type { Actor, Role } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { identityErrorMessage } from "./labels";

export type UserActionResult = { ok: true; userId?: string } | { ok: false; message: string };

const INVALID_INPUT: UserActionResult = { ok: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง" };

const roleSchema = z.object({
  role: z.enum(["maker", "checker", "approver", "finance_admin", "board", "system_admin", "content_editor", "content_publisher"]),
  approverTier: z.number().optional(),
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
  username: z.string().trim().min(1).max(40),
  email: z.string().max(320),
  password: z.string().max(200),
});
const usernameSchema = z.object({ userId: z.uuid(), username: z.string().trim().min(1).max(40), reason: z.string().max(1000) });
const assignSchema = z.object({ userId: z.uuid(), roles: z.array(roleSchema).max(6), reason: z.string().max(1000) });
const resetSchema = z.object({ userId: z.uuid(), newPassword: z.string().max(200), reason: z.string().max(1000) });
const unlinkSchema = z.object({ userId: z.uuid(), reason: z.string().max(1000) });

/**
 * ทุก action เรียก requireActor เองและไม่แตะฐานข้อมูลถ้าไม่ผ่าน
 * ไม่คืนข้อความดิบของระบบ และไม่ log ข้อมูลที่อาจมีรหัสผ่าน
 */
async function run(
  work: (tx: Tx, actor: Actor) => Promise<{ userId?: string } | void>,
): Promise<UserActionResult> {
  try {
    const actor = await requireActor(await headers());
    const result = await withTransaction((tx) => work(tx, actor));
    return { ok: true, userId: result?.userId };
  } catch (error) {
    if (error instanceof IdentityError) return { ok: false, message: identityErrorMessage(error.code) };
    console.error("user administration failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, message: "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง" };
  }
}

export async function createUserAction(input: {
  name: string;
  username: string;
  email: string;
  password: string;
}): Promise<UserActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return run(async (tx, actor) => createUser(tx, actor, parsed.data));
}

export async function setUsernameAction(input: { userId: string; username: string; reason: string }): Promise<UserActionResult> {
  const parsed = usernameSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return run((tx, actor) => setUsername(tx, actor, parsed.data.userId, parsed.data.username, parsed.data.reason));
}

export async function assignRolesAction(input: {
  userId: string;
  roles: { role: Role; approverTier?: number }[];
  reason: string;
}): Promise<UserActionResult> {
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return run((tx, actor) => assignRoles(tx, actor, parsed.data.userId, parsed.data.roles, parsed.data.reason));
}

export async function resetPasswordAction(input: {
  userId: string;
  newPassword: string;
  reason: string;
}): Promise<UserActionResult> {
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return run((tx, actor) => resetPassword(tx, actor, parsed.data.userId, parsed.data.newPassword, parsed.data.reason));
}

export async function issueLineLinkInviteAction(input: {
  userId: string;
  reason: string;
}): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const parsed = unlinkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง" };
  try {
    const actor = await requireActor(await headers());
    const url = await withTransaction(async (tx) => {
      const issued = await issueLineLinkInvite(tx, actor, parsed.data.userId, parsed.data.reason);
      const base = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
      return `${base}/line-link/${issued.token}`;
    });
    return { ok: true, url };
  } catch (error) {
    if (error instanceof IdentityError) return { ok: false, message: identityErrorMessage(error.code) };
    console.error("line invite failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, message: "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง" };
  }
}

export async function unlinkLineAction(input: { userId: string; reason: string }): Promise<UserActionResult> {
  const parsed = unlinkSchema.safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return run((tx, actor) => unlinkLine(tx, actor, parsed.data.userId, parsed.data.reason));
}
