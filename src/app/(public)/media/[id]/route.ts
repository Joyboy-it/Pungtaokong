import { z } from "zod";
import { SiteContentError, siteContent } from "@/modules/site-content";

const nosniff = { "X-Content-Type-Options": "nosniff" };
const notFound = () =>
  new Response("ไม่พบไฟล์นี้", {
    status: 404,
    headers: { ...nosniff, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

const MIME_EXT: Record<string, string> = {
  "image/webp": ".webp",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

function buildDownloadDisposition(fileName: string, mime: string): string {
  const ext = MIME_EXT[mime] ?? "";
  const stripped = fileName.replace(/[\r\n"\\]/g, "").trim();
  const base = stripped.replace(/\.[a-z0-9]{2,5}$/i, "") || "photo";
  const finalName = ext ? `${base}${ext}` : stripped || "photo";
  const asciiFallback = `${base.replace(/[^\x20-\x7e]/g, "").replace(/[;"]/g, "").trim() || "photo"}${ext}`;
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(finalName)}`;
}

/**
 * ภาพของเว็บสาธารณะ เปิดได้เฉพาะภาพที่ใช้ในเนื้อหาที่เผยแพร่แล้ว ภาพของฉบับร่างหรือที่เลิกแสดงแล้วตอบ 404
 * เส้นทางนี้ไม่ต้องล็อกอิน และไม่แตะตารางเอกสารการเงิน
 * รองรับ ?download=1 เพื่อดาวน์โหลดภาพเต็มขนาด และ ?w=600 เพื่อเปิดภาพย่อสำหรับกริดและ Filmstrip
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return notFound();
  const params = new URL(request.url).searchParams;
  const download = params.get("download") === "1";
  const thumb = !download && params.get("w") === "600";

  try {
    const file = thumb
      ? await siteContent.readPublishedMedia(id, { thumb: true })
      : await siteContent.readPublishedMedia(id);
    const headers: Record<string, string> = {
      ...nosniff,
      "Content-Type": file.mime,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "public, max-age=31536000, immutable",
    };
    if (download) {
      headers["Content-Disposition"] = buildDownloadDisposition(file.fileName, file.mime);
    }
    return new Response(Buffer.from(file.bytes), { status: 200, headers });
  } catch (error) {
    if (error instanceof SiteContentError && error.code === "NOT_FOUND") return notFound();
    console.error("public media failed:", error instanceof Error ? error.name : "unknown error");
    return new Response("เปิดไฟล์ไม่สำเร็จ", {
      status: 500,
      headers: { ...nosniff, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
