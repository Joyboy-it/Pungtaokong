import { isLanguage, type Language } from "./index";

export const LANGUAGE_COOKIE = "pungtaokong-language";

/** ภาษาบัญชีมาก่อนคุกกี้ ค่าที่ไม่รู้จักตกไปค่าถัดไป สุดท้ายเป็นไทย */
export function resolveDisplayLanguage(input: { account?: unknown; cookie?: unknown }): Language {
  if (isLanguage(input.account)) return input.account;
  if (isLanguage(input.cookie)) return input.cookie;
  return "th";
}
