// ลิงก์ฝังแผนที่ Google ไฟล์นี้ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฝั่งผู้ใช้

/** แผนที่เริ่มต้นของมูลนิธิ ใช้เมื่อการ์ดติดต่อที่เผยแพร่แล้วยังไม่มีช่องนี้ และเมื่อยังไม่เคยเผยแพร่การ์ด */
export const MAP_EMBED_DEFAULT =
  "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3877.134078558917!2d100.5209709!3d13.6496069!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x30e2a3004d29c85f%3A0x5358482fcccd1994!2z4Lio4Liy4Lil4LmA4LiI4LmJ4Liy4LmA4Lil4LmI4Liy4Lib4Li24LiH4LmA4LiW4LmI4Liy4LiB4LiHIOC4quC4p-C4meC4nOC4seC4geC4nuC4o-C4sOC4m-C4o-C4sOC5geC4lOC4hw!5e0!3m2!1sen!2sth!4v1796183165580!5m2!1sen!2sth";

/** คืนลิงก์ฝังที่ผ่านการตรวจ หรือ null เมื่อไม่ใช่ https://www.google.com/maps/embed */
export function parseMapEmbedUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "www.google.com" || url.pathname !== "/maps/embed") return null;
  if (url.username !== "" || url.password !== "" || url.port !== "") return null;
  if (!url.searchParams.get("pb")) return null;
  return url.toString();
}

/** ลิงก์เปิด Google Maps ในแท็บใหม่ จากพิกัดที่อยู่ในลิงก์ฝัง หรือ null เมื่อลิงก์ฝังไม่ผ่านการตรวจ */
export function mapOpenUrl(embedUrl: string): string | null {
  const embed = parseMapEmbedUrl(embedUrl);
  if (!embed) return null;
  const pb = new URL(embed).searchParams.get("pb") ?? "";
  const place = pb.match(/!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/);
  if (!place) return embed;
  return `https://www.google.com/maps/search/?api=1&query=${place[2]},${place[1]}`;
}
