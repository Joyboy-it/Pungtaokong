import type { SettingValues } from "@/modules/site-content";
import { ABOUT, CONTACT, DONATE_CHANNELS, HERO, NOTICE, SOCIAL_LINKS, STATS } from "./content";

export type SiteConfig = {
  /** null = ไม่แสดงแถบประกาศ */
  notice: { text: string; linkLabel: string } | null;
  hero: { heading: string; lead: string; imageSrc: string; imageAlt: string; uploaded: boolean };
  stats: { value: string; unit: string; label: string }[];
  contact: { address: string; phone: string; email: string; hours: string; lineOa: string };
  social: { label: string; href: string }[];
  about: { history: string; vision: string; mission: string[]; board: string; team: string; license: string };
  donate: { note: string; bankName: string; accountName: string; accountNo: string; promptPay: string };
};

/**
 * รวมค่าตั้งที่เผยแพร่แล้วกับข้อความตัวอย่างสำรอง: การ์ดที่ยังไม่เคยเผยแพร่ใช้ข้อความตัวอย่างเดิม
 * การ์ดที่เผยแพร่แล้วใช้ค่าของมูลนิธิทั้งหมด ช่องที่เว้นว่างถือว่าตั้งใจไม่แสดง
 */
export function resolveConfig(settings: Partial<SettingValues>): SiteConfig {
  const { notice, hero, stats, contact, social, about, donate } = settings;
  return {
    notice: notice ? (notice.enabled ? { text: notice.text, linkLabel: notice.linkLabel } : null) : NOTICE,
    hero: hero
      ? {
          heading: hero.heading,
          lead: hero.lead,
          imageSrc: hero.imageMediaId ? `/media/${hero.imageMediaId}` : "",
          imageAlt: hero.imageAlt,
          uploaded: hero.imageMediaId !== null,
        }
      : { heading: HERO.heading, lead: HERO.lead, imageSrc: HERO.imageSrc, imageAlt: HERO.imageAlt, uploaded: false },
    stats: stats ? stats.items : STATS,
    contact: contact ?? CONTACT,
    social: social ? social.items : SOCIAL_LINKS,
    about: about ?? ABOUT,
    donate: donate ?? DONATE_CHANNELS,
  };
}
