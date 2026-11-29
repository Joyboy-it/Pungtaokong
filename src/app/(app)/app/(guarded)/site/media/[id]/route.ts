import { z } from "zod";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { SiteContentError, siteContent } from "@/modules/site-content";

const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const text = (status: number, message: string) =>
  new Response(message, { status, headers: { ...noStore, "Content-Type": "text/plain; charset=utf-8" } });

/**
 * ดูตัวอย่างภาพของเว็บสำหรับเจ้าหน้าที่ รวมภาพของฉบับร่าง เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * สถานะ: 200 ภาพ, 401 ยังไม่เข้าสู่ระบบ, 404 ไม่มีสิทธิ์หรือไม่พบภาพ
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  let actor: Actor;
  try {
    actor = await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError) {
      return error.code === "UNAUTHENTICATED" ? text(401, "กรุณาเข้าสู่ระบบอีกครั้ง") : text(404, "ไม่พบไฟล์นี้");
    }
    throw error;
  }
  if (!z.string().uuid().safeParse(id).success) return text(404, "ไม่พบไฟล์นี้");

  try {
    const file = await siteContent.readMediaForStaff(actor, id);
    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: { ...noStore, "Content-Type": file.mime, "Content-Security-Policy": "default-src 'none'; sandbox" },
    });
  } catch (error) {
    if (error instanceof SiteContentError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) {
      return text(404, "ไม่พบไฟล์นี้");
    }
    console.error("open site media failed:", error instanceof Error ? error.name : "unknown error");
    return text(500, "เปิดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}
