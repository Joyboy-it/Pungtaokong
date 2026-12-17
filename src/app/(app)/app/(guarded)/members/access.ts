import { notFound } from "next/navigation";
import { MemberError } from "@/modules/members";

/** โหลดรายการ ถ้าไม่พบหรือผู้ใช้ไม่มีสิทธิ์เห็น ตอบ 404 เหมือนกัน (ไม่บอกว่ามีอยู่) */
export async function orNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof MemberError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}
