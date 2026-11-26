import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { DocumentError } from "@/modules/documents";
import { ExpenseError, expenses } from "@/modules/expenses";
import { IdentityError } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";

const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const text = (status: number, message: string) =>
  new Response(message, { status, headers: { ...noStore, "Content-Type": "text/plain; charset=utf-8" } });

/** ชื่อไฟล์สำหรับส่วนหัว: ASCII สำรอง + filename* (RFC 5987) เพื่อให้ชื่อไทยแสดงถูกต้อง */
function contentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\;]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * เปิดดูไฟล์แนบของรายจ่าย (บันทึกประวัติการเปิดดู) เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * สถานะ: 200 ไฟล์, 401 ยังไม่เข้าสู่ระบบ, 404 ไม่มีสิทธิ์/ไม่พบรายการหรือไฟล์
 */
export async function GET(request: Request, context: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await context.params;

  let actor: Actor;
  try {
    actor = await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError) {
      return error.code === "UNAUTHENTICATED"
        ? text(401, "กรุณาเข้าสู่ระบบอีกครั้ง")
        : text(404, "ไม่พบไฟล์นี้");
    }
    throw error;
  }
  const ids = z.object({ id: z.string().uuid(), docId: z.string().uuid() }).safeParse({ id, docId });
  if (!ids.success) return text(404, "ไม่พบไฟล์นี้");

  try {
    const file = await withTransaction((tx) => expenses.openFile(tx, actor, ids.data.id, ids.data.docId));
    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: { ...noStore, "Content-Type": file.mime, "Content-Disposition": contentDisposition(file.fileName) },
    });
  } catch (error) {
    if (
      (error instanceof ExpenseError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) ||
      (error instanceof DocumentError && error.code === "NOT_FOUND")
    ) {
      return text(404, "ไม่พบไฟล์นี้");
    }
    console.error("open file failed:", error instanceof Error ? error.name : "unknown error");
    return text(500, "เปิดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}
