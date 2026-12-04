// ลิงก์เพจ Facebook และที่อยู่ปลั๊กอินไทม์ไลน์ ไฟล์นี้ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฝั่งผู้ใช้

/** โฮสต์ที่ยอมรับ ลิงก์ที่เก็บแล้วถูกนำไปใส่ใน iframe จึงรับเฉพาะ Facebook */
const FACEBOOK_HOSTS = ["facebook.com", "www.facebook.com", "m.facebook.com"];

/** เพจเริ่มต้นของมูลนิธิ ใช้เมื่อยังไม่เคยเผยแพร่การ์ดตั้งค่าและเมื่อเว้นช่องลิงก์ว่าง */
export const FACEBOOK_DEFAULTS = {
  enabled: true,
  pageUrl: "https://www.facebook.com/profile.php?id=61597256122892",
  heading: "ติดตามข่าวสารทาง Facebook",
};

/** คืนลิงก์เพจที่ผ่านการตรวจ หรือ null เมื่อไม่ใช่ https ของ Facebook (ไม่มีชื่อผู้ใช้ รหัสผ่าน หรือพอร์ต) */
export function parseFacebookPageUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !FACEBOOK_HOSTS.includes(url.hostname)) return null;
  if (url.username !== "" || url.password !== "" || url.port !== "") return null;
  return url.toString();
}

/** ขนาดเริ่มต้นของปลั๊กอิน หน้าเว็บวัดกรอบจริงแล้วขอขนาดที่พอดีอีกครั้ง */
export const FACEBOOK_PLUGIN_WIDTH = 320;
export const FACEBOOK_PLUGIN_HEIGHT = 600;

/** ขอบเขตที่ปลั๊กอินเพจของ Facebook รับได้ */
const PLUGIN_WIDTH = { min: 180, max: 500 };
const PLUGIN_HEIGHT = { min: 70, max: 1200 };

function pluginSize(value: number, bounds: { min: number; max: number }): number {
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(value)));
}

/** ที่อยู่ iframe ไทม์ไลน์ของเพจ คืน null ถ้าลิงก์ไม่ผ่านการตรวจ ขนาดที่ส่งมาถูกบีบให้อยู่ในขอบเขตของ Facebook */
export function facebookPluginSrc(pageUrl: string, size?: { width: number; height: number }): string | null {
  const href = parseFacebookPageUrl(pageUrl);
  if (!href) return null;
  const params = new URLSearchParams({
    href,
    tabs: "timeline",
    width: String(pluginSize(size?.width ?? FACEBOOK_PLUGIN_WIDTH, PLUGIN_WIDTH)),
    height: String(pluginSize(size?.height ?? FACEBOOK_PLUGIN_HEIGHT, PLUGIN_HEIGHT)),
    small_header: "true",
    adapt_container_width: "true",
    hide_cover: "false",
    show_facepile: "false",
  });
  return `https://www.facebook.com/plugins/page.php?${params.toString()}`;
}
