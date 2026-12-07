import { FACEBOOK_DEFAULTS } from "@/modules/site-content";
import type { SettingValues } from "@/modules/site-content";
import { ABOUT, CONTACT, DONATE_CHANNELS, HERO, NOTICE, SOCIAL_LINKS, STATS } from "./content";
import { resolveIdentity } from "./identity";
import type { Identity } from "./identity";

export type SiteConfig = {
  /** ชื่อ คำอธิบายสั้น และโลโก้ของมูลนิธิ logoSrc = "" คือยังไม่มีโลโก้ */
  identity: Identity;
  /** null = ไม่แสดงแถบประกาศ showUntil = วันสุดท้ายที่แสดง (YYYY-MM-DD ตามเวลาไทย) ตรวจตอนเรนเดอร์ ไม่ใช่ตอนอ่านข้อมูลที่ถูกแคช */
  notice: { text: string; linkLabel: string; href: string; showUntil: string | null } | null;
  hero: {
    heading: string;
    lead: string;
    imageSrc: string;
    imageAlt: string;
    uploaded: boolean;
    primaryLabel: string;
  };
  /** ภาพพื้นหลังโซนโครงการ ข่าว และวารสาร imageSrc = "" คือยังไม่มีภาพ */
  homeBand: { imageSrc: string; imageAlt: string };
  /** null = ปิดฟีด Facebook ซ่อนทั้งส่วน */
  facebook: { heading: string; pageUrl: string } | null;
  stats: { value: string; unit: string; label: string }[];
  /** mapUrl = null คือไม่แสดงแผนที่ */
  contact: { address: string; phone: string; email: string; hours: string; lineOa: string; mapUrl: string | null };
  social: { label: string; href: string }[];
  about: { history: string; vision: string; mission: string[]; board: string; team: string; licenseMediaId: string | null; deedMediaId: string | null };
  donate: { note: string; bankName: string; accountName: string; accountNo: string; promptPay: string };
};

export type ResolveOptions = {
  /** เส้นทางเปิดภาพที่อัปโหลด เว็บจริงใช้ /media (เฉพาะภาพที่เผยแพร่แล้ว) หน้าตัวอย่างของเจ้าหน้าที่ใช้ /app/site/media (เห็นภาพของฉบับร่างด้วย) */
  mediaBase?: string;
};

/**
 * รวมค่าตั้งที่เผยแพร่แล้วกับข้อความตัวอย่างสำรอง: การ์ดที่ยังไม่เคยเผยแพร่ใช้ข้อความตัวอย่างเดิม
 * การ์ดที่เผยแพร่แล้วใช้ค่าของมูลนิธิทั้งหมด ช่องที่เว้นว่างถือว่าตั้งใจไม่แสดง
 */
export function resolveConfig(settings: Partial<SettingValues>, options: ResolveOptions = {}): SiteConfig {
  const { identity, notice, hero, homeBand, facebook, stats, contact, social, about, donate } = settings;
  const mediaBase = options.mediaBase ?? "/media";
  return {
    identity: resolveIdentity(identity ?? null, mediaBase),
    notice: notice
      ? notice.enabled
        ? { text: notice.text, linkLabel: notice.linkLabel, href: notice.linkHref, showUntil: notice.showUntil }
        : null
      : NOTICE,
    hero: hero
      ? {
          heading: hero.heading,
          lead: hero.lead,
          imageSrc: hero.imageMediaId ? `${mediaBase}/${hero.imageMediaId}` : "",
          imageAlt: hero.imageAlt,
          uploaded: hero.imageMediaId !== null,
          primaryLabel: hero.primaryLabel,
        }
      : {
          heading: HERO.heading,
          lead: HERO.lead,
          imageSrc: HERO.imageSrc,
          imageAlt: HERO.imageAlt,
          uploaded: false,
          primaryLabel: HERO.primaryLabel,
        },
    homeBand: {
      imageSrc: homeBand?.imageMediaId ? `${mediaBase}/${homeBand.imageMediaId}` : "",
      imageAlt: homeBand?.imageAlt ?? "",
    },
    facebook: facebook
      ? facebook.enabled
        ? { heading: facebook.heading, pageUrl: facebook.pageUrl }
        : null
      : { heading: FACEBOOK_DEFAULTS.heading, pageUrl: FACEBOOK_DEFAULTS.pageUrl },
    stats: stats ? stats.items : STATS,
    contact: contact ?? CONTACT,
    social: social ? social.items : SOCIAL_LINKS,
    about: about ?? ABOUT,
    donate: donate ?? DONATE_CHANNELS,
  };
}
