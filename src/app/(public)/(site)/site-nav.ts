export type SiteNavItem = { href: string; label: string; built: boolean };

/** ทุกหน้าในผังเว็บ หน้าที่ built เป็น false ยังไม่ถูกสร้าง จึงไม่แสดงในเมนู (ไม่มีลิงก์ตาย) */
export const SITE_NAV_ALL: SiteNavItem[] = [
  { href: "/about", label: "เกี่ยวกับเรา", built: true },
  { href: "/projects", label: "โครงการและกิจกรรม", built: true },
  { href: "/news", label: "ข่าวสารและบทความ", built: true },
  { href: "/albums", label: "อัลบั้มกิจกรรม", built: true },
  { href: "/books", label: "วารสารและหนังสือ", built: true },
  { href: "/products", label: "สินค้า", built: true },
  { href: "/members", label: "รหัสสมาชิก", built: true },
  { href: "/support", label: "ร่วมสนับสนุน", built: false },
  { href: "/transparency", label: "ความโปร่งใส", built: false },
  { href: "/contact", label: "ติดต่อเรา", built: true },
];

export const DONATE_HREF = "/donate";
export const LOGIN_HREF = "/login";
export const PRIVACY_HREF = "/privacy";

export function siteNavItems(): SiteNavItem[] {
  return SITE_NAV_ALL.filter((item) => item.built);
}
