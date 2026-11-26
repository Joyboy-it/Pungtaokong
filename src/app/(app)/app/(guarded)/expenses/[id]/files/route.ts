import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { DocumentError, MAX_DOCUMENT_BYTES } from "@/modules/documents";
import type { DocumentKind } from "@/modules/documents";
import { ExpenseError, expenses } from "@/modules/expenses";
import { IdentityError, can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { domainErrorMessage } from "../../../domain-messages";

/** ขนาดเนื้อหาที่รับได้: ไฟล์สูงสุด 10 MB รวมส่วนหัวของ multipart ไม่เกิน 0.5 MB */
const MAX_BODY_BYTES = MAX_DOCUMENT_BYTES + 512 * 1024;
const KINDS: readonly DocumentKind[] = ["quote", "invoice", "receipt", "payment_proof", "other"];

const reply = (status: number, body: { ok: true; documentId: string } | { ok: false; message: string }) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, message: string) => reply(status, { ok: false, message });

/**
 * อัปโหลดไฟล์แนบของรายจ่าย (multipart: kind, file) เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * สถานะ: 200 สำเร็จ, 400 ข้อมูลไม่ถูกต้อง, 401 ยังไม่เข้าสู่ระบบ, 403 ไม่มีสิทธิ์/ไม่พบรายการ, 413 ไฟล์ใหญ่เกิน
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  let actor: Actor;
  try {
    actor = await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError) {
      return error.code === "UNAUTHENTICATED"
        ? fail(401, "กรุณาเข้าสู่ระบบอีกครั้ง")
        : fail(403, "คุณไม่มีสิทธิ์แนบไฟล์ กรุณายืนยันตัวตนสองชั้นหรือติดต่อผู้ดูแลระบบ");
    }
    throw error;
  }
  if (!can(actor, "record.create") && !can(actor, "record.post")) return fail(403, "คุณไม่มีสิทธิ์แนบไฟล์กับรายจ่าย");

  // ปฏิเสธก่อนอ่านเนื้อหา ถ้าผู้ส่งบอกขนาดเกินเพดาน
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return fail(413, "ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");
  }
  if (!z.string().uuid().safeParse(id).success) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกไฟล์ใหม่");
  }
  const kind = form.get("kind");
  const file = form.get("file");
  if (typeof kind !== "string" || !KINDS.includes(kind as DocumentKind) || !(file instanceof File)) {
    return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกประเภทเอกสารและไฟล์");
  }
  if (file.size > MAX_DOCUMENT_BYTES) return fail(413, "ไฟล์ใหญ่เกิน 10 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้");

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { documentId } = await withTransaction((tx) =>
      expenses.attachFile(tx, actor, id, { kind: kind as DocumentKind, file: { name: file.name, bytes } }),
    );
    return reply(200, { ok: true, documentId });
  } catch (error) {
    if (error instanceof ExpenseError && (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")) {
      return fail(403, "คุณไม่มีสิทธิ์แนบไฟล์กับรายการนี้ หรือไม่พบรายการนี้");
    }
    const message = domainErrorMessage(error);
    if (error instanceof DocumentError && error.code === "TOO_LARGE") return fail(413, message ?? "ไฟล์ใหญ่เกินกำหนด");
    if ((error instanceof ExpenseError || error instanceof DocumentError) && message) {
      return fail(error instanceof DocumentError && error.code === "STORAGE_NOT_CONFIGURED" ? 500 : 400, message);
    }
    console.error("upload failed:", error instanceof Error ? error.name : "unknown error");
    return fail(500, "อัปโหลดไฟล์ไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง");
  }
}
