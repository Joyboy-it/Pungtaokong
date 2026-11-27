"use server";

import { cookies, headers } from "next/headers";
import { isLanguage, type Language } from "@/i18n";
import { LANGUAGE_COOKIE } from "@/i18n/resolve";
import { withTransaction } from "@/lib/db";
import { getLanguage } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";

export async function writeLanguageCookie(language: Language): Promise<void> {
  const jar = await cookies();
  jar.set(LANGUAGE_COOKIE, language, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 400,
  });
}

/** หน้าเข้าสู่ระบบยังไม่มีบัญชี จำภาษาไว้ที่เบราว์เซอร์อย่างเดียว */
export async function setPublicLanguageAction(language: Language): Promise<{ ok: true } | { ok: false }> {
  if (!isLanguage(language)) return { ok: false };
  await writeLanguageCookie(language);
  return { ok: true };
}

/** หลังเข้าสู่ระบบ ให้คุกกี้ตรงกับภาษาของบัญชี เพื่อให้หน้าเข้าสู่ระบบหลังออกจากระบบยังเป็นภาษานั้น */
export async function syncLanguageCookieAction(): Promise<void> {
  try {
    const session = await requireSession(await headers());
    const language = await withTransaction((tx) => getLanguage(tx, session.actor.id));
    await writeLanguageCookie(language);
  } catch {
    // เข้าแอปต่อได้ ภาษาของหน้าหลังล็อกอินอ่านจากบัญชีอยู่แล้ว
  }
}
