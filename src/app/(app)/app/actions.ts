"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { translate, type Language } from "@/i18n";
import { writeLanguageCookie } from "@/i18n/actions";
import { withTransaction } from "@/lib/db";
import { IdentityError, setLanguage, setTextSize } from "@/modules/identity";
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
      return { ok: false, message: translate("th", "textSize.invalid") };
    }
    throw error;
  }
}

/** ผู้ใช้ตั้งภาษาของตัวเอง แล้วจำไว้ในเบราว์เซอร์ด้วย */
export async function setLanguageAction(language: Language): Promise<ActionResult> {
  let session;
  try {
    session = await requireSession(await headers());
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  try {
    await withTransaction((tx) => setLanguage(tx, session.actor, language));
    await writeLanguageCookie(language);
    return { ok: true };
  } catch (error) {
    if (error instanceof IdentityError && error.code === "INVALID_LANGUAGE") {
      return { ok: false, message: translate("th", "shell.languageInvalid") };
    }
    throw error;
  }
}
