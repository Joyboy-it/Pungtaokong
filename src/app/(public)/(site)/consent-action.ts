"use server";

import { cookies } from "next/headers";
import { CONSENT_COOKIE, CONSENT_MAX_AGE, parseEmbedConsent, serializeEmbedConsent } from "./consent";

type ConsentInput = {
  facebook?: boolean;
  maps?: boolean;
  youtube?: boolean;
};

/** บันทึกว่าให้ฝัง Facebook, Google Maps และ YouTube หรือไม่ ค่าที่ไม่ใช่ boolean ไม่ถูกเขียน และคงค่าส่วนที่ไม่ได้ส่งมา */
export async function setEmbedConsentAction(input: ConsentInput): Promise<{ ok: true } | { ok: false }> {
  if (typeof input !== "object" || input === null) return { ok: false };
  const provided = [input.facebook, input.maps, input.youtube].filter((value) => value !== undefined);
  if (provided.length === 0 || provided.some((value) => typeof value !== "boolean")) {
    return { ok: false };
  }
  const jar = await cookies();
  const current = parseEmbedConsent(jar.get(CONSENT_COOKIE)?.value);
  const base = current.status === "set" ? current : { facebook: false, maps: false, youtube: false };
  const next = {
    facebook: input.facebook ?? base.facebook,
    maps: input.maps ?? base.maps,
    youtube: input.youtube ?? base.youtube,
  };
  jar.set(CONSENT_COOKIE, serializeEmbedConsent(next), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    maxAge: CONSENT_MAX_AGE,
  });
  return { ok: true };
}
