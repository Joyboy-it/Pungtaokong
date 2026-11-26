import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { IdentityError, can } from "@/modules/identity";
import type { Actor, Permission } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { identityErrorMessage } from "./users/labels";

export type ActionResult = { ok: true } | { ok: false; message: string };

export const INVALID_INPUT: ActionResult = { ok: false, message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง" };

/**
 * ตัวกลางของ server action หน้าตั้งค่า: ตรวจผู้ใช้และสิทธิ์ก่อนเปิด transaction เสมอ
 * `domainMessage` แปลงข้อผิดพลาดของโมดูลเป็นข้อความไทย (คืน null ถ้าไม่รู้จัก)
 * ไม่คืนข้อความดิบของระบบ และ log เฉพาะชื่อข้อผิดพลาด
 */
export async function runSettingsAction(
  permission: Permission,
  work: (tx: Tx, actor: Actor) => Promise<ActionResult | void>,
  domainMessage: (error: unknown) => string | null,
): Promise<ActionResult> {
  try {
    const actor = await requireActor(await headers());
    if (!can(actor, permission)) return { ok: false, message: identityErrorMessage("FORBIDDEN") };
    const result = await withTransaction((tx) => work(tx, actor));
    return result ?? { ok: true };
  } catch (error) {
    if (error instanceof IdentityError) return { ok: false, message: identityErrorMessage(error.code) };
    const known = domainMessage(error);
    if (known) return { ok: false, message: known };
    console.error("settings action failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, message: "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง" };
  }
}
