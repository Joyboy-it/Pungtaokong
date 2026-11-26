import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import type { Tx } from "@/lib/db";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { identityErrorMessage } from "./settings/users/labels";
import { domainErrorMessage } from "./domain-messages";
export type { ActionResult } from "./settings/run-action";
/** ไม่ผ่านการตรวจรูปแบบของข้อมูลที่ส่งมา (ชนิดแคบกว่าของหน้าตั้งค่า เพื่อให้ผลลัพธ์ที่มีค่าเสริมใช้ร่วมได้) */
export const INVALID_INPUT = {
  ok: false,
  message: "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง",
} as const;

const GENERIC_FAILURE = "ทำรายการไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง";

/**
 * ตัวกลางของ server action หน้าเงินและรายจ่าย: ตรวจผู้ใช้และสิทธิ์เบื้องต้น (`allowed`) ก่อนเปิด transaction เสมอ
 * สิทธิ์ละเอียดและการแยกหน้าที่ตัดสินที่โมดูล ผลลัพธ์เสริม (เช่น warnings) ส่งกลับผ่านค่าที่ `work` คืน
 * ไม่คืนข้อความดิบของระบบ และ log เฉพาะชื่อข้อผิดพลาด
 */
export async function runAction<T extends object = Record<never, never>>(
  allowed: (actor: Actor) => boolean,
  work: (tx: Tx, actor: Actor) => Promise<T | void>,
): Promise<({ ok: true } & T) | { ok: false; message: string }> {
  try {
    const actor = await requireActor(await headers());
    if (!allowed(actor)) return { ok: false, message: identityErrorMessage("FORBIDDEN") };
    const result = await withTransaction((tx) => work(tx, actor));
    return { ok: true, ...(result ?? ({} as T)) };
  } catch (error) {
    if (error instanceof IdentityError) return { ok: false, message: identityErrorMessage(error.code) };
    const known = domainErrorMessage(error);
    if (known) return { ok: false, message: known };
    console.error("action failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, message: GENERIC_FAILURE };
  }
}