import sharp from "sharp";
import { SiteContentError } from "./errors";
import { sniffImage } from "./sniff";

/** ด้านยาวสูงสุดของรูปเว็บสาธารณะ เท่ากับหน้าหนังสือเต็ม */
export const PUBLIC_IMAGE_EDGE = 1600;
/** ด้านยาวสูงสุดของภาพย่อสำหรับกริดอัลบั้มและแถบ Filmstrip */
export const PUBLIC_THUMB_EDGE = 600;
const WEBP_QUALITY = 80;
const THUMB_WEBP_QUALITY = 76;

/**
 * ย่อรูปเว็บสาธารณะเป็น WebP คุณภาพ 80 ด้านยาวไม่เกิน 1600 พิกเซล คงสัดส่วนและพื้นโปร่งใส
 * WebP ที่เล็กอยู่แล้วเก็บไบต์เดิม เพื่อไม่บีบหน้าหนังสือซ้ำ
 */
export async function preparePublicImage(bytes: Uint8Array): Promise<{ bytes: Uint8Array; mime: "image/webp" }> {
  if (!sniffImage(bytes)) throw new SiteContentError("INVALID_TYPE", "Only JPEG, PNG and WebP images are accepted");
  let width = 0;
  let height = 0;
  let format = "";
  try {
    const meta = await sharp(bytes, { failOn: "error", animated: false }).metadata();
    width = meta.width ?? 0;
    height = meta.height ?? 0;
    format = meta.format ?? "";
  } catch {
    throw new SiteContentError("INVALID_INPUT", "ไฟล์ภาพใช้ไม่ได้ กรุณาเลือกไฟล์ใหม่");
  }
  if (width < 1 || height < 1) throw new SiteContentError("INVALID_INPUT", "ไฟล์ภาพใช้ไม่ได้ กรุณาเลือกไฟล์ใหม่");
  if (format === "webp" && width <= PUBLIC_IMAGE_EDGE && height <= PUBLIC_IMAGE_EDGE) {
    return { bytes, mime: "image/webp" };
  }
  try {
    const out = await sharp(bytes, { failOn: "error", animated: false })
      .rotate()
      .resize({ width: PUBLIC_IMAGE_EDGE, height: PUBLIC_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
    return { bytes: new Uint8Array(out), mime: "image/webp" };
  } catch {
    throw new SiteContentError("INVALID_INPUT", "ไฟล์ภาพใช้ไม่ได้ กรุณาเลือกไฟล์ใหม่");
  }
}

/** ย่อรูปที่บันทึกแล้วเป็นภาพย่อ WebP ด้านยาวไม่เกิน 600 พิกเซล สำหรับแสดงในกริดให้โหลดไว */
export async function preparePublicThumb(bytes: Uint8Array): Promise<Uint8Array> {
  const out = await sharp(bytes, { failOn: "error", animated: false })
    .rotate()
    .resize({ width: PUBLIC_THUMB_EDGE, height: PUBLIC_THUMB_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: THUMB_WEBP_QUALITY })
    .toBuffer();
  return new Uint8Array(out);
}
