import { notFound } from "next/navigation";
import { z } from "zod";
import { AuctionError } from "@/modules/auction";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";

/** ผู้ที่เปิดดูหน้ารายรับได้ (ตรงกับที่โมดูลประมูลอนุญาต) */
export const canSeeIncome = (actor: Actor): boolean =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "report.view");

/** ผู้ที่ทำขั้นตอนใดขั้นตอนหนึ่งของรายการประมูลได้ (ขั้นละเอียดและการแยกหน้าที่ตัดสินที่โมดูล) */
export const takesPart = (actor: Actor): boolean =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post");

/** id ที่ไม่ใช่ UUID ไม่ต้องไปถามฐานข้อมูล */
export function requireId(id: string): void {
  if (!z.string().uuid().safeParse(id).success) notFound();
}

/** โหลดรายการ ถ้าไม่พบหรือผู้ใช้ไม่มีสิทธิ์เห็น ตอบ 404 เหมือนกัน (ไม่บอกว่ามีอยู่) */
export async function orNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}
