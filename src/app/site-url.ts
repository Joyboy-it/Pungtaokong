/** ที่อยู่เว็บสำหรับ sitemap และ robots ใช้ค่าเดียวกับ BETTER_AUTH_URL (ที่อยู่ที่ผู้ใช้เปิดแอป) */
export function siteUrl(): string {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}
