// ตรวจและแปลงลิงก์วิดีโอ YouTube สำหรับอัลบั้มกิจกรรม (ADR 0019)
// ไม่พึ่งฐานข้อมูล ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และฟอร์มฝั่งผู้ใช้

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const MAIN_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
const PATH_PREFIXES = new Set(["shorts", "embed", "live"]);

export type ParsedYouTube = {
  id: string;
  watchUrl: string;
};

export function isYouTubeVideoId(value: string): boolean {
  return YOUTUBE_ID_RE.test(value);
}

/**
 * รับลิงก์ YouTube แบบ watch, youtu.be, shorts, live หรือ embed ที่ขึ้นต้นด้วย https://
 * คืนรหัสวิดีโอ 11 ตัวอักษรและลิงก์มาตรฐาน หรือ null ถ้าไม่ใช่ลิงก์ที่รองรับ
 */
export function parseYouTubeUrl(raw: string): ParsedYouTube | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter((part) => part.length > 0);
  let id: string | null = null;

  if (SHORT_HOSTS.has(host)) {
    id = segments[0] ?? null;
  } else if (MAIN_HOSTS.has(host)) {
    if (segments[0] === "watch") {
      id = url.searchParams.get("v");
    } else if (segments.length >= 2 && PATH_PREFIXES.has(segments[0] ?? "")) {
      id = segments[1] ?? null;
    }
  }

  if (!id || !YOUTUBE_ID_RE.test(id)) return null;
  return { id, watchUrl: youtubeWatchUrl(id) };
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** ใช้โดเมน youtube-nocookie เพื่อลดคุกกี้ติดตาม และปิดวิดีโอแนะนำข้ามช่อง */
export function youtubeEmbedSrc(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
}
