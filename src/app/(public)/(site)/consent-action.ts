"use server";

import { cookies } from "next/headers";
import { CONSENT_COOKIE, CONSENT_MAX_AGE, serializeEmbedConsent } from "./consent";

/** บันทึกว่าให้ฝัง Facebook และ Google Maps หรือไม่ ค่าที่ไม่ใช่ boolean ไม่ถูกเขียน */
export async function setEmbedConsentAction(input: {
  facebook: boolean;
  maps: boolean;
}): Promise<{ ok: true } | { ok: false }> {
  if (typeof input !== "object" || input === null || typeof input.facebook !== "boolean" || typeof input.maps !== "boolean") {
    return { ok: false };
  }
  const jar = await cookies();
  jar.set(CONSENT_COOKIE, serializeEmbedConsent(input), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    maxAge: CONSENT_MAX_AGE,
  });
  return { ok: true };
}
