import { z } from "zod";
import { SiteContentError, siteContent } from "@/modules/site-content";

const nosniff = { "X-Content-Type-Options": "nosniff" };
const notFound = () =>
  new Response("ไม่พบไฟล์นี้", {
    status: 404,
    headers: { ...nosniff, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

/**
 * ภาพของเว็บสาธารณะ เปิดได้เฉพาะภาพที่ใช้ในเนื้อหาที่เผยแพร่แล้ว ภาพของฉบับร่างหรือที่เลิกแสดงแล้วตอบ 404
 * เส้นทางนี้ไม่ต้องล็อกอิน และไม่แตะตารางเอกสารการเงิน
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return notFound();

  try {
    const file = await siteContent.readPublishedMedia(id);
    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: {
        ...nosniff,
        "Content-Type": file.mime,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    if (error instanceof SiteContentError && error.code === "NOT_FOUND") return notFound();
    console.error("public media failed:", error instanceof Error ? error.name : "unknown error");
    return new Response("เปิดไฟล์ไม่สำเร็จ", {
      status: 500,
      headers: { ...nosniff, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
