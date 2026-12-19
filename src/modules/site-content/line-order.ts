/** จัดรูปแบบราคาบาทจากข้อความทศนิยม (เช่น "1250.5" -> "1,250.50") โดยไม่แปลงผ่าน float */
export function formatThbPrice(raw: string): string {
  const cleaned = raw.trim().replace(/,/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return raw;
  const intPart = match[1].replace(/^0+(?=\d)/, "");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fracPart = (match[2] ?? "").padEnd(2, "0");
  return `${grouped}.${fracPart}`;
}

export type LineOrderProduct = {
  title: string;
  sku: string | null;
  price: string;
  url?: string;
};

/** ข้อความสั่งซื้อหรือสอบถามสินค้าที่เติมให้อัตโนมัติในแชท LINE OA */
export function buildLineOrderMessage(product: LineOrderProduct, mode: "order" | "inquiry" = "order"): string {
  const prefix = mode === "inquiry" ? "สอบถามสินค้า" : "สนใจสั่งซื้อสินค้า";
  const skuPart = product.sku ? ` (รหัส ${product.sku})` : "";
  const base = `${prefix}: ${product.title}${skuPart} ราคา ${formatThbPrice(product.price)} บาท`;
  return product.url ? `${base}\n${product.url}` : base;
}

export type LineOrderLink = {
  href: string;
  /** true = ใช้ลิงก์ oaMessage ที่เติมข้อความสั่งซื้อให้อัตโนมัติ */
  isDirectMessage: boolean;
  message: string;
};

const OA_ID_PATTERN = /^@[A-Za-z0-9._-]{1,64}$/;

/** แยก LINE OA ID (@...) จากข้อความหรือ URL ของ LINE */
function extractOaId(value: string): string | null {
  if (OA_ID_PATTERN.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host !== "line.me" && !host.endsWith(".line.me")) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  for (const segment of segments) {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      continue;
    }
    if (OA_ID_PATTERN.test(decoded)) return decoded;
  }
  return null;
}

/** ตรวจว่าเป็นลิงก์ LINE อย่างปลอดภัย (https://lin.ee/... หรือ https://line.me/...) */
function safeLineUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (host === "lin.ee" || host === "line.me" || host.endsWith(".line.me")) {
    return url.toString();
  }
  return null;
}

/**
 * สร้างลิงก์สั่งซื้อผ่าน LINE OA (ทางเลือกที่ 1):
 * - ถ้าเป็น @ID หรือ URL line.me ที่มี @ID -> เปิด oaMessage พร้อมข้อความสั่งซื้ออัตโนมัติ
 * - ถ้าเป็นลิงก์สั้น https://lin.ee/... -> เปิดลิงก์ LINE ตรง
 * - ถ้ายังไม่ตั้งค่าหรือเป็นข้อความตัวอย่าง -> คืน null เพื่อให้หน้าเว็บใช้ลิงก์ติดต่อมูลนิธิแทน
 */
export function buildLineOrderLink(
  lineOa: string,
  product: LineOrderProduct,
  mode: "order" | "inquiry" = "order",
): LineOrderLink | null {
  const trimmed = lineOa.trim();
  if (!trimmed || trimmed === "ยังไม่ได้ตั้งค่า LINE OA") return null;

  const message = buildLineOrderMessage(product, mode);
  const oaId = extractOaId(trimmed);
  if (oaId) {
    return {
      href: `https://line.me/R/oaMessage/${encodeURIComponent(oaId)}/?${encodeURIComponent(message)}`,
      isDirectMessage: true,
      message,
    };
  }

  const direct = safeLineUrl(trimmed);
  if (direct) {
    return { href: direct, isDirectMessage: false, message };
  }

  return null;
}
