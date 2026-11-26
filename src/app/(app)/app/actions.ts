"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { IdentityError, setTextSize } from "@/modules/identity";
import type { TextSize } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";

export type ActionResult = { ok: true } | { ok: false; message: string };

/** ผู้ใช้ตั้งขนาดตัวอักษรของตัวเอง (เรียก requireSession เองทุกครั้ง ไม่พึ่ง layout) */
export async function setTextSizeAction(size: TextSize): Promise<ActionResult> {
  let session;
  try {
    session = await requireSession(await headers());
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  try {
    await withTransaction((tx) => setTextSize(tx, session.actor, size));
    return { ok: true };
  } catch (error) {
    if (error instanceof IdentityError && error.code === "INVALID_TEXT_SIZE") {
      return { ok: false, message: "ขนาดตัวอักษรที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่" };
    }
    throw error;
  }
}
