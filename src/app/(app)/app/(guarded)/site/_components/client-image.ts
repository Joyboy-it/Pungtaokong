// ย่อและบีบอัดภาพฝั่งเบราว์เซอร์ก่อนส่งขึ้นเซิร์ฟเวอร์ ช่วยให้รูปถ่ายจากมือถือ/กล้องที่ใหญ่กว่า 5 MB อัปโหลดได้ทันทีและเร็วขึ้น

const CLIENT_MAX_EDGE = 1600;
const CLIENT_TRIGGER_BYTES = 1_500_000;
const SERVER_SAFE_BYTES = 4_800_000;

async function decodeImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error("decode failed"));
      node.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

function replaceExt(fileName: string, ext: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "") || "photo";
  return `${base}${ext}`;
}

/**
 * ย่อความละเอียดด้านยาวสุดไม่เกิน 1600px และแปลงเป็น WebP/JPEG เมื่อไฟล์ใหญ่หรือความละเอียดสูง
 * หากเบราว์เซอร์ไม่รองรับหรือแปลงไม่สำเร็จจะคืนไฟล์เดิมอย่างปลอดภัย
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") return file;
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;

  let decoded: Awaited<ReturnType<typeof decodeImage>> | null = null;
  try {
    decoded = await decodeImage(file);
    const { width, height } = decoded;
    if (width < 1 || height < 1) return file;

    const longest = Math.max(width, height);
    if (longest <= CLIENT_MAX_EDGE && file.size <= CLIENT_TRIGGER_BYTES) {
      return file;
    }

    const scale = longest > CLIENT_MAX_EDGE ? CLIENT_MAX_EDGE / longest : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    decoded.draw(ctx, targetW, targetH);

    let blob = await canvasToBlob(canvas, "image/webp", 0.85);
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
    }
    if (blob && blob.size > SERVER_SAFE_BYTES) {
      const smaller = await canvasToBlob(canvas, blob.type, 0.72);
      if (smaller && smaller.size < blob.size) blob = smaller;
    }
    if (!blob) return file;

    if (blob.size < file.size || file.size > SERVER_SAFE_BYTES) {
      const ext = blob.type === "image/webp" ? ".webp" : ".jpg";
      return new File([blob], replaceExt(file.name, ext), { type: blob.type });
    }
    return file;
  } catch {
    return file;
  } finally {
    decoded?.cleanup();
  }
}
