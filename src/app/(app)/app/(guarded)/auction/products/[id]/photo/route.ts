import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import { DocumentError, MAX_DOCUMENT_BYTES } from "@/modules/documents";
import { IdentityError, can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { domainErrorMessage } from "../../../../domain-messages";

/** ขนาดเนื้อหาที่รับได้: รูปสูงสุด 10 MB รวมส่วนหัวของ multipart ไม่เกิน 0.5 MB */
const MAX_BODY_BYTES = MAX_DOCUMENT_BYTES + 512 * 1024;
const TOO_LARGE = "รูปใหญ่เกิน 10 MB กรุณาเลือกรูปที่เล็กกว่านี้";
const WRONG_TYPE = "รับเฉพาะรูป JPEG หรือ PNG กรุณาเลือกรูปใหม่";
const UNAUTHENTICATED = "กรุณาเข้าสู่ระบบอีกครั้ง";

const noStore = { "Cache-Control": "private, no-store" };
type Reply = { ok: true; photoVersion?: string } | { ok: false; message: string };
const reply = (status: number, body: Reply) => Response.json(body, { status, headers: noStore });
const fail = (status: number, message: string) => reply(status, { ok: false, message });

async function actorOf(request: Request): Promise<{ actor: Actor } | { response: Response }> {
  try {
    return { actor: await requireActor(request.headers) };
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") return { response: fail(401, UNAUTHENTICATED) };
    throw error;
  }
}

/** แปลงข้อผิดพลาดของงานรูปเป็นคำตอบ (ไม่เปิดรายละเอียดภายใน) */
function failure(error: unknown): Response {
  if (error instanceof AuctionError && (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")) {
    return fail(404, "ไม่พบสินค้านี้ หรือคุณไม่มีสิทธิ์แก้ไขสินค้านี้");
  }
  if (error instanceof DocumentError) {
    if (error.code === "TOO_LARGE") return fail(413, TOO_LARGE);
    if (error.code === "INVALID_TYPE") return fail(400, WRONG_TYPE);
    if (error.code === "STORAGE_NOT_CONFIGURED") return fail(500, domainErrorMessage(error) ?? "ยังไม่ได้ตั้งค่าที่เก็บไฟล์ กรุณาแจ้งผู้ดูแลระบบ");
    const message = domainErrorMessage(error);
    if (message) return fail(400, message);
  }
  console.error("product photo failed:", error instanceof Error ? error.name : "unknown error");
  return fail(500, "จัดการรูปไม่สำเร็จ ระบบไม่ได้เปลี่ยนแปลงข้อมูล กรุณาลองอีกครั้ง");
}

/**
 * ตั้งหรือเปลี่ยนรูปสินค้า (multipart: file, JPEG/PNG ไม่เกิน 10 MB) เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * สถานะ: 200 สำเร็จ, 400 ข้อมูลไม่ถูกต้อง, 401 ยังไม่เข้าสู่ระบบ, 403 ไม่มีสิทธิ์, 404 ไม่พบสินค้า, 413 ไฟล์ใหญ่เกิน
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const who = await actorOf(request);
  if ("response" in who) return who.response;
  const { actor } = who;
  if (!can(actor, "record.create")) return fail(403, "คุณไม่มีสิทธิ์เปลี่ยนรูปสินค้า");

  // ปฏิเสธก่อนอ่านเนื้อหา ถ้าผู้ส่งบอกขนาดเกินเพดาน
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return fail(413, TOO_LARGE);
  if (!z.string().uuid().safeParse(id).success) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกรูปใหม่");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง กรุณาเลือกรูป");
  if (file.size > MAX_DOCUMENT_BYTES) return fail(413, TOO_LARGE);

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { version } = await withTransaction((tx) => auction.products.setPhoto(tx, actor, id, { bytes }));
    return reply(200, { ok: true, photoVersion: version });
  } catch (error) {
    return failure(error);
  }
}

/** เอารูปสินค้าออก (200 สำเร็จ แม้สินค้านั้นไม่มีรูปอยู่แล้ว) */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const who = await actorOf(request);
  if ("response" in who) return who.response;
  const { actor } = who;
  if (!can(actor, "record.create")) return fail(403, "คุณไม่มีสิทธิ์เปลี่ยนรูปสินค้า");
  if (!z.string().uuid().safeParse(id).success) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง");

  try {
    await withTransaction((tx) => auction.products.removePhoto(tx, actor, id));
    return reply(200, { ok: true });
  } catch (error) {
    return failure(error);
  }
}

/**
 * ส่งรูปสินค้าให้ผู้ที่ดูทะเบียนสินค้าได้ เส้นทางนี้ไม่ผ่าน layout จึงตรวจ session และสิทธิ์เองทุกครั้ง
 * ลิงก์มี ?v=เลขรุ่น ซึ่งเปลี่ยนเมื่อเปลี่ยนรูป จึงให้เบราว์เซอร์เก็บไว้ในเครื่องของผู้ใช้ได้ (private)
 * สถานะ: 200 รูป, 401 ยังไม่เข้าสู่ระบบ, 404 ไม่มีสิทธิ์/ไม่พบสินค้าหรือรูป
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const text = (status: number, message: string) =>
    new Response(message, { status, headers: { ...noStore, "X-Content-Type-Options": "nosniff", "Content-Type": "text/plain; charset=utf-8" } });

  let actor: Actor;
  try {
    actor = await requireActor(request.headers);
  } catch (error) {
    if (error instanceof IdentityError) {
      return error.code === "UNAUTHENTICATED" ? text(401, UNAUTHENTICATED) : text(404, "ไม่พบรูปนี้");
    }
    throw error;
  }
  if (!z.string().uuid().safeParse(id).success) return text(404, "ไม่พบรูปนี้");

  try {
    const photo = await withTransaction((tx) => auction.products.openPhoto(tx, actor, id));
    return new Response(Buffer.from(photo.bytes), {
      status: 200,
      headers: { "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Type": photo.mime },
    });
  } catch (error) {
    if ((error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) || (error instanceof DocumentError && error.code === "NOT_FOUND")) {
      return text(404, "ไม่พบรูปนี้");
    }
    console.error("open product photo failed:", error instanceof Error ? error.name : "unknown error");
    return text(500, "เปิดรูปไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}
