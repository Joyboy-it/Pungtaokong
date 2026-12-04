import { cookies } from "next/headers";
import { CONSENT_COOKIE, parseEmbedConsent, type EmbedConsent } from "./consent";

/** อ่านตัวเลือกที่บันทึกไว้ ไม่เขียนคุกกี้ */
export async function readEmbedConsent(): Promise<EmbedConsent> {
  const jar = await cookies();
  return parseEmbedConsent(jar.get(CONSENT_COOKIE)?.value);
}
