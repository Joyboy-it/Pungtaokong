import { siteContent } from "@/modules/site-content";
import type { SettingValues } from "@/modules/site-content";
import { FOUNDATION_NAME, TAGLINE } from "./content";

export type Identity = {
  name: string;
  tagline: string;
  /** "" = ยังไม่มีโลโก้ */
  logoSrc: string;
};

/** ข้อมูลมูลนิธิที่เผยแพร่แล้ว ยังไม่เคยเผยแพร่ใช้ชื่อและข้อความเดิม คำอธิบายสั้นที่เว้นว่างใช้ข้อความเดิมของเว็บ */
export function resolveIdentity(setting: SettingValues["identity"] | null, mediaBase = "/media"): Identity {
  if (!setting) return { name: FOUNDATION_NAME, tagline: TAGLINE, logoSrc: "" };
  return {
    name: setting.name,
    tagline: setting.tagline === "" ? TAGLINE : setting.tagline,
    logoSrc: setting.logoMediaId ? `${mediaBase}/${setting.logoMediaId}` : "",
  };
}

/** อ่านสดจากฐานข้อมูลสำหรับหน้าที่อยู่นอกเว็บสาธารณะ เช่น ใบรับเงินและบิล ถ้าอ่านไม่สำเร็จให้ผู้เรียกจัดการเอง */
export async function loadIdentity(): Promise<Identity> {
  return resolveIdentity(await siteContent.getFoundationIdentity());
}
